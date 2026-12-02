using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class StudioShell : Form
{
    const string Origin = "https://studio.cueminta.test";
    static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CueMinta Studio");
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    Control startupError;
    bool initializing;
    readonly NotifyIcon tray = new NotifyIcon { Text = "CueMinta Studio" };
    readonly Timer trayClickTimer = new Timer { Interval = SystemInformation.DoubleClickTime + 25 };
    Rectangle fullBounds;
    FormWindowState fullState;
    Rectangle miniBounds;
    sealed class ActiveRender
    {
        public Process Process;
        public bool Cancelled;
    }
    readonly Dictionary<string,ActiveRender> activeRenders = new Dictionary<string,ActiveRender>();
    readonly HashSet<string> renderJournal = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    string completedClip, staging;
    bool mini, changing, ready, closeToTray, exitRequested, useMini = true;
    readonly string initialFile;
    readonly ObsConnection obsConnection;
    readonly PhoneRemote remote;

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")]
    static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
    [DllImport("user32.dll")]
    static extern bool UnregisterHotKey(IntPtr window, int id);

    [STAThread]
    static void Main(string[] args)
    {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var wake = new System.Threading.EventWaitHandle(false, System.Threading.EventResetMode.AutoReset, @"Local\CueMinta.Studio.Activate"))
        using (var instance = new System.Threading.Mutex(false, @"Local\CueMinta.Studio.Unified"))
        {
            bool acquired;
            try { acquired = instance.WaitOne(0); }
            catch (System.Threading.AbandonedMutexException) { acquired = true; }
            if (!acquired) { wake.Set(); return; }

            try
            {
                using (var studio = new StudioShell(args.Length == 1 ? args[0] : null))
                using (var activation = new Timer { Interval = 300 })
                {
                    activation.Tick += delegate { if (wake.WaitOne(0)) studio.RestoreStudio(null); };
                    activation.Start();
                    Application.Run(studio);
                }
            }
            finally { instance.ReleaseMutex(); }
        }
    }

    StudioShell(string initial)
    {
        initialFile = initial;
        obsConnection = new ObsConnection(Data, Push);
        remote = new PhoneRemote(action=>{
            if(!IsDisposed && IsHandleCreated) BeginInvoke((MethodInvoker)delegate { Push(new { type="remoteMark", action }); });
        });
        Text = "CueMinta Studio";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Application;
        tray.Icon = Icon;
        Font = new Font("Segoe UI", 10);
        AutoScaleMode = AutoScaleMode.Dpi;
        StartPosition = FormStartPosition.CenterScreen;
        var screen = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1440, screen.Width), Math.Min(900, screen.Height));
        MinimumSize = MinimumFor(screen);
        Directory.CreateDirectory(Data);
        ReadMediaToolsSetting();
        RecoverTemporaryFiles();
        staging = Path.Combine(Data, "Previews", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        ReadBounds();
        miniBounds = ReadMiniBounds();
        Controls.Add(view);
        CreateChrome();

        var menu = new ContextMenuStrip();
        menu.Items.Add("Open CueMinta Studio", null, delegate { RestoreStudio(null); });
        menu.Items.Add("Show Mini", null, delegate { OpenMini(); });
        menu.Items.Add("Mark highlight", null, delegate { Push(new { type = "hotkey", action = "mark" }); });
        menu.Items.Add("Exit", null, delegate { exitRequested = true; Close(); exitRequested = false; });
        tray.ContextMenuStrip = menu;
        tray.MouseClick += TrayMouseClick;
        tray.MouseDoubleClick += TrayMouseDoubleClick;
        tray.MouseDown += delegate(object sender, MouseEventArgs e) { if(e.Button!=MouseButtons.Left)trayClickTimer.Stop(); };
        trayClickTimer.Tick += delegate { trayClickTimer.Stop(); OpenMini(); };
        tray.BalloonTipClicked += delegate { if (File.Exists(completedClip)) OpenFile(completedClip, false); };
        Resize += delegate {
            if (!changing && !mini && WindowState == FormWindowState.Minimized)
                BeginInvoke((MethodInvoker)delegate { if (useMini) OpenMini(); else HideToTray(); });
        };
        ResizeEnd += delegate { if (mini) SaveMiniBounds(); else SaveBounds(); };
        Resize += delegate {
            if (!changing && !mini && WindowState != FormWindowState.Minimized) fullState = WindowState;
        };
        LocationChanged += delegate { if (!mini && WindowState == FormWindowState.Normal && !changing) fullBounds = Bounds; };
        Shown += async delegate { await Initialize(); };
        FormClosing += delegate(object sender, FormClosingEventArgs e) {
            if (!exitRequested && mini && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                BeginInvoke((MethodInvoker)delegate { RestoreStudio(null); });
                return;
            }
            if (!exitRequested && e.CloseReason == CloseReason.UserClosing && closeToTray)
            { e.Cancel = true; HideToTray(); return; }
            if (activeRenders.Count != 0) { e.Cancel = true; RestoreStudio("queue"); Push(new { type = "notice", message = "Cancel or finish the active export before exiting." }); }
            else SaveBounds();
        };
        FormClosed += delegate {
            CancelScanAudio();
            UnregisterHotKey(Handle, 1);
            UnregisterHotKey(Handle, 2);
            remote.Dispose();
            obsConnection.Dispose();
            trayClickTimer.Dispose();
            tray.Dispose();
            menu.Dispose();
            foreach (var file in Directory.EnumerateFiles(staging)) { try { File.Delete(file); } catch (IOException) {} }
            try { Directory.Delete(staging); } catch (IOException) {}
        };
    }

    static Size MinimumFor(Rectangle area) { return new Size(Math.Min(760, area.Width), Math.Min(540, area.Height)); }

    void ReadBounds()
    {
        try
        {
            string[] parts = File.ReadAllText(Path.Combine(Data, "window.txt")).Split(',');
            if (parts.Length != 4) return;
            var bounds = new Rectangle(Int32.Parse(parts[0]), Int32.Parse(parts[1]), Int32.Parse(parts[2]), Int32.Parse(parts[3]));
            if (bounds.Width < 600 || bounds.Height < 420 || !Screen.AllScreens.Any(s => Rectangle.Intersect(bounds,s.WorkingArea).Width > 300 &&
                Rectangle.Intersect(bounds,s.WorkingArea).Height > 200)) return;
            StartPosition = FormStartPosition.Manual;
            Bounds = bounds;
        }
        catch (Exception) {}
    }

    Rectangle ReadMiniBounds()
    {
        try
        {
            string[] values = File.ReadAllText(Path.Combine(Data,"mini-window.txt")).Split(',');
            if (values.Length != 4) return Rectangle.Empty;
            var rect = new Rectangle(Int32.Parse(values[0]),Int32.Parse(values[1]),Int32.Parse(values[2]),Int32.Parse(values[3]));
            if (rect.Width >= 350 && rect.Height >= 240 && Screen.AllScreens.Any(s =>
                Rectangle.Intersect(rect,s.WorkingArea).Width >= 250 && Rectangle.Intersect(rect,s.WorkingArea).Height >= 170))
                return rect;
        }
        catch (Exception) {}
        return Rectangle.Empty;
    }

    void SaveMiniBounds()
    {
        if (!mini || WindowState != FormWindowState.Normal) return;
        miniBounds = Bounds;
        try
        {
            File.WriteAllText(Path.Combine(Data,"mini-window.txt"),
                String.Format("{0},{1},{2},{3}",miniBounds.X,miniBounds.Y,miniBounds.Width,miniBounds.Height));
        }
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
    }

    void SaveBounds()
    {
        if (!mini && WindowState == FormWindowState.Normal) fullBounds = Bounds;
        if (fullBounds.IsEmpty) return;
        try { File.WriteAllText(Path.Combine(Data, "window.txt"), String.Format("{0},{1},{2},{3}",fullBounds.X, fullBounds.Y, fullBounds.Width, fullBounds.Height)); }
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
    }

    const int ProfileConflict = unchecked((int)0x8007139F);

    async Task Initialize()
    {
        if (initializing || IsDisposed || Disposing) return;
        initializing = true;
        if (startupError != null) { startupError.Dispose(); startupError = null; }

        try
        {
            for (int attempt = 0; ; attempt++)
            {
                try { await InitializeView(); break; }
                catch (Exception ex)
                {
                    if (ex.HResult != ProfileConflict || attempt >= 2) throw;
                }
                view.Dispose();
                await Task.Delay(600 * (attempt + 1));
                if (IsDisposed || Disposing) return;
                view = new WebView2 { Dock = DockStyle.Fill };
                Controls.Add(view);
            }
        }
        catch (Exception ex)
        {
            if (IsDisposed || Disposing) return;
            view.Dispose();
            view = new WebView2 { Dock = DockStyle.Fill };
            Controls.Add(view);
            ShowStartupError(ex);
        }
        finally { initializing = false; }
    }

    void ShowStartupError(Exception ex)
    {
        var panel = new FlowLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(36), FlowDirection = FlowDirection.TopDown,
            WrapContents = false, AutoScroll = true, BackColor = Color.FromArgb(23,25,29), ForeColor = Color.WhiteSmoke };
        panel.Controls.Add(new Label { AutoSize = true, Text = "CueMinta Studio couldn’t start", Font = new Font("Segoe UI Semibold", 20) });
        panel.Controls.Add(new Label { AutoSize = true, MaximumSize = new Size(620,0), Margin = new Padding(3,10,3,16),
            Text = ex.HResult == ProfileConflict
                ? "An older CueMinta window may still be using the local profile. Close any other CueMinta windows, including ones in the system tray, then retry. Your saved data stays in place."
                : "WebView2 couldn’t initialize. Check that the Microsoft Edge WebView2 Runtime is available, then retry. Error " + ex.HResult.ToString("X8") + "." });
        var retry = new Button { Text = "Retry startup", AutoSize = true, FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(201,27,66), ForeColor = Color.White, Padding = new Padding(9,4,9,4) };
        retry.Click += async delegate { await Initialize(); };
        panel.Controls.Add(retry);
        startupError = panel;
        Controls.Add(panel);
        panel.BringToFront();
        PositionChrome();
    }

    async Task InitializeView()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Data, "WebView"));
            await view.EnsureCoreWebView2Async(env);
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            try
            {
                core.Settings.IsNonClientRegionSupportEnabled = true;
                supportsWebDrag = true;
            }
            catch (NotImplementedException) { supportsWebDrag = false; }
            catch (COMException ex)
            {
                if (ex.HResult != unchecked((int)0x80004001) && ex.HResult != unchecked((int)0x80004002)) throw;
                supportsWebDrag = false;
            }
            PositionChrome();
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.SetVirtualHostNameToFolderMapping("studio.cueminta.test", Path.Combine(root,"ui"), CoreWebView2HostResourceAccessKind.DenyCors);
            core.SetVirtualHostNameToFolderMapping("player.cueminta.test", Path.Combine(root,"ui"), CoreWebView2HostResourceAccessKind.DenyCors);
            core.SetVirtualHostNameToFolderMapping("preview.cueminta.test", staging, CoreWebView2HostResourceAccessKind.DenyCors);
            core.AddWebResourceRequestedFilter(LocalMediaOrigin + "*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += ServeLocalMedia;
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) { if (e.Uri != Origin + "/index.html") e.Cancel = true; };
            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
            core.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e) { e.State = CoreWebView2PermissionState.Deny; };
            core.WebMessageReceived += Receive;
            view.Source = new Uri(Origin + "/index.html");
            fullBounds = Bounds;
            tray.Visible = true;
        }
        catch (Exception) { if (!IsDisposed && !Disposing) throw; }
    }

    protected override void WndProc(ref Message m)
    {
        if (HandleChromeMessage(ref m)) return;
        const int closeMessage = 0x0010;
        const int systemCommand = 0x0112;
        const int closeCommand = 0xF060;
        if (mini && !exitRequested && (m.Msg == closeMessage ||
            (m.Msg == systemCommand && (m.WParam.ToInt64() & 0xFFF0) == closeCommand)))
        {
            BeginInvoke((MethodInvoker)delegate { if (mini) RestoreStudio(null); });
            return;
        }
        if (m.Msg == 0x0312)
            Push(new { type = "hotkey", action = m.WParam.ToInt32() == 1 ? "mark" : "last30" });
        base.WndProc(ref m);
    }

    void Push(object message)
    {
        if (!IsDisposed && view.CoreWebView2 != null)
            view.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));
    }

    void TrayMouseClick(object sender,MouseEventArgs e)
    {
        if(e.Button!=MouseButtons.Left)return;
        trayClickTimer.Stop();
        trayClickTimer.Start();
    }

    void TrayMouseDoubleClick(object sender,MouseEventArgs e)
    {
        if(e.Button!=MouseButtons.Left)return;
        trayClickTimer.Stop();
        RestoreStudio(null);
    }

    void OpenMini()
    {
        if (!ready || changing) return;
        if (mini) { Show(); Activate(); return; }
        changing = true;
        if (WindowState != FormWindowState.Minimized) fullState = WindowState;
        if (WindowState == FormWindowState.Normal) fullBounds = Bounds;
        if (fullBounds.IsEmpty) fullBounds = RestoreBounds;
        mini = true;
        var area = Screen.FromRectangle(fullBounds).WorkingArea;
        WindowState = FormWindowState.Normal;
        FormBorderStyle = FormBorderStyle.SizableToolWindow;
        MinimumSize = Size.Empty;
        if (!miniBounds.IsEmpty) area = Screen.FromRectangle(miniBounds).WorkingArea;
        Location = new Point(area.Left + area.Width / 2, area.Top + area.Height / 2);
        MinimumSize = new Size(Math.Min(area.Width,ScaleChrome(320)), Math.Min(area.Height,ScaleChrome(240)));
        int width = Math.Min(area.Width,Math.Max(MinimumSize.Width,miniBounds.IsEmpty ? ScaleChrome(406) : miniBounds.Width));
        int height = Math.Min(area.Height,Math.Max(MinimumSize.Height,miniBounds.IsEmpty ? ScaleChrome(359) : miniBounds.Height));
        int x = miniBounds.IsEmpty ? area.Right - width - ScaleChrome(16) : miniBounds.Left;
        int y = miniBounds.IsEmpty ? area.Bottom - height - ScaleChrome(16) : miniBounds.Top;
        Bounds = new Rectangle(Math.Min(area.Right-width,Math.Max(area.Left,x)),
            Math.Min(area.Bottom-height,Math.Max(area.Top,y)),width,height);
        TopMost = true;
        ShowInTaskbar = false;
        Show();
        PositionChrome();
        Push(new { type = "mode", mini = true });
        changing = false;
    }

    void HideToTray() { if (mini) SaveMiniBounds(); Hide(); }

    void RestoreStudio(string page)
    {
        changing = true;
        if (mini)
        {
            mini = false;
            TopMost = false;
            FormBorderStyle = FormBorderStyle.Sizable;
            ShowInTaskbar = true;
            MinimumSize = MinimumFor(Screen.FromRectangle(fullBounds).WorkingArea);
            Bounds = fullBounds;
            WindowState = fullState;
        }
        else if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Show();
        Activate();
        PositionChrome();
        Push(new { type = "mode", mini = false, page });
        changing = false;
    }

    async void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (args.Source != Origin + "/index.html") return;
        Dictionary<string,object> msg;
        try { msg = json.Deserialize<Dictionary<string,object>>(args.WebMessageAsJson); }
        catch (ArgumentException) { return; }
        string id = TextOf(msg,"id");
        try
        {
            object data = null;
            switch (TextOf(msg,"action"))
            {
                case "ready":
                    ready = true;
                    obsConnection.Restore();
                    if (File.Exists(initialFile) && (await GetMediaTools()).Directory != null) data = await Describe(initialFile);
                    break;
                case "clipboardRead": data = Clipboard.GetText(); break;
                case "clipboardWrite": Clipboard.SetText(TextOf(msg,"text")); break;
                case "drop":
                    var dropped = args.AdditionalObjects.Count == 1 ? args.AdditionalObjects[0] as CoreWebView2File : null;
                    if (dropped == null) throw new InvalidOperationException("Drop a single local recording.");
                    data = await Describe(dropped.Path);
                    break;
                case "obsConnect":
                    obsConnection.Connect((int)Num(msg,"port"),TextOf(msg,"password"), TextOf(msg,"remember") == "True");
                    break;
                case "obsDisconnect": obsConnection.Disconnect(); break;
                case "remoteStart": data = remote.Start(); break;
                case "remoteStop": remote.Stop(); break;
                case "pick":
                    using (var dialog = new OpenFileDialog { Filter = "Video recordings|*.mp4;*.mkv;*.mov;*.webm;*.avi;*.m4v;*.mpeg;*.ts;*.mpg|All files|*.*" })
                        if (dialog.ShowDialog(this) == DialogResult.OK) data = await Describe(dialog.FileName);
                    break;
                case "save":
                    string kind = TextOf(msg,"kind");
                    string extension = kind == "audio" ? "m4a" : kind == "frame" ? "png" : "mp4";
                    string filter = kind == "audio" ? "M4A audio|*.m4a" : kind == "frame" ? "PNG image|*.png" : "MP4 video|*.mp4";
                    using (var dialog = new SaveFileDialog { Filter = filter, DefaultExt = extension,
                        FileName = Path.GetFileName(TextOf(msg,"name")), InitialDirectory = TextOf(msg,"folder"), OverwritePrompt = false })
                        if (dialog.ShowDialog(this) == DialogResult.OK) {
                            if (File.Exists(dialog.FileName)) throw new IOException("Choose a new filename to keep the existing clip.");
                            data = dialog.FileName;
                        }
                    break;
                case "openSource": data = await Describe(TextOf(msg,"path")); break;
                case "frame": data = await Frame(TextOf(msg,"path"), Num(msg,"time"), TextOf(msg,"purpose")); break;
                case "saveFrame":
                    await SaveStill(TextOf(msg,"path"),TextOf(msg,"output"),Num(msg,"time"));
                    break;
                case "waveform":
                    data = await Waveform(TextOf(msg,"path"),Num(msg,"time"),Num(msg,"length"));
                    break;
                case "scanInspect": data = await InspectScanAudio(TextOf(msg,"path")); break;
                case "scanAudio":
                    data = await ReadScanAudio(TextOf(msg,"path"), TextOf(msg,"fingerprint"),
                        Num(msg,"start"), Num(msg,"seconds"), (int)Num(msg,"track"));
                    break;
                case "scanCancel": CancelScanAudio(); break;
                case "verifyExport":
                    data = ReadExportReceipt(TextOf(msg,"job"),TextOf(msg,"path"),TextOf(msg,"mode"));
                    break;
                case "previewVideo": data = await PreviewVideo(TextOf(msg,"path"), Num(msg,"time"), Num(msg,"length")); break;
                case "previewClip": data = MediaUrl(Path.GetFullPath(TextOf(msg,"path"))); break;
                case "open": OpenFile(TextOf(msg,"path"), TextOf(msg,"location") == "True"); break;
                case "projectDestination": data = ProjectDestination(TextOf(msg,"root"),TextOf(msg,"project"),TextOf(msg,"category")); break;
                case "detectPauses": data = await DetectPauses(TextOf(msg,"path"),Num(msg,"start"),Num(msg,"end"),Num(msg,"minimum")); break;
                case "export": await Export(msg); break;
                case "cancel":
                    ActiveRender pending;
                    if (activeRenders.TryGetValue(TextOf(msg,"job"),out pending) && !pending.Process.HasExited)
                    {
                        pending.Cancelled = true;
                        await StopRenderTree(pending.Process);
                    }
                    break;
                case "theme":
                    SetChromeTheme(TextOf(msg,"dark") == "True");
                    break;
                case "closeTray": closeToTray = TextOf(msg,"value") == "True"; break;
                case "miniPreference": useMini = TextOf(msg,"value") == "True"; break;
                case "mini": OpenMini(); break;
                case "trayStatus":
                    string title = TextOf(msg,"value");
                    tray.Text = title.Length <= 63 ? title : title.Substring(0,63);
                    break;
                case "hide": Hide(); break;
                case "restore": RestoreStudio(TextOf(msg,"page")); break;
                case "shortcuts":
                    UnregisterHotKey(Handle, 1); UnregisterHotKey(Handle, 2);
                    if (TextOf(msg,"value") == "True") {
                        bool first = RegisterConfiguredKey(msg,1,"markKey","markMods");
                        bool second = RegisterConfiguredKey(msg,2,"lastKey","lastMods");
                        if (!first || !second) {
                            UnregisterHotKey(Handle,1); UnregisterHotKey(Handle,2);
                            throw new InvalidOperationException("A CueMinta shortcut is already in use.");
                        }
                    }
                    break;
                case "startup":
                    using (var run = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                    {
                        if (TextOf(msg,"value") == "True") run.SetValue("CueMinta Studio", Quote(Application.ExecutablePath));
                        else run.DeleteValue("CueMinta Studio", false);
                    }
                    break;
                case "folder":
                    using (var folder = new FolderBrowserDialog { Description = "Choose the default folder for exported clips", SelectedPath = TextOf(msg,"path") })
                        if (folder.ShowDialog(this) == DialogResult.OK) data = folder.SelectedPath;
                    break;
                case "recycle":
                    string exported = Path.GetFullPath(TextOf(msg,"path"));
                    if (!File.Exists(exported) || !new[] {".mp4",".m4a"}.Contains(Path.GetExtension(exported).ToLowerInvariant()) ||
                        String.Equals(exported,Path.GetFullPath(TextOf(msg,"source")),StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("This exported video cannot be moved.");
                    Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(exported, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs,
                        Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin);
                    break;
                case "releaseInfo":
                    data = new { version = ReleaseInfo.Version, publisher = ReleaseInfo.Publisher };
                    break;
                case "checkUpdate":
                    checkedRelease = null;
                    checkedRelease = await StudioUpdates.Check();
                    data = new { available = checkedRelease.Available, version = checkedRelease.Version,
                        published = checkedRelease.Published, downloadable = checkedRelease.Archive != null };
                    break;
                case "downloadUpdate":
                    data = await DownloadConfirmedUpdate();
                    break;
                case "openUpdateFolder":
                    string updateFolder = Path.Combine(Data, "Updates");
                    if (Directory.Exists(updateFolder))
                        Process.Start(new ProcessStartInfo(updateFolder) { UseShellExecute = true });
                    break;
                case "openReleases":
                    Process.Start(new ProcessStartInfo(ReleaseInfo.ReleasesUrl) { UseShellExecute = true });
                    break;
                case "diagnostics":
                    using (var diagnostics = new SaveFileDialog { Filter = "Diagnostic log|*.txt", FileName = "CueMinta-diagnostics.txt", DefaultExt = "txt" })
                    {
                        if (diagnostics.ShowDialog(this) == DialogResult.OK)
                        {
                            string recent = Path.Combine(Data,"last-render.log");
                            File.WriteAllText(diagnostics.FileName, "CueMinta Studio" + Environment.NewLine +
                                "Windows: " + Environment.OSVersion.Version + Environment.NewLine +
                                "WebView2: " + view.CoreWebView2.Environment.BrowserVersionString + Environment.NewLine +
                                (File.Exists(recent) ? File.ReadAllText(recent) : "No render diagnostics collected yet."));
                            data = diagnostics.FileName;
                        }
                    }
                    break;
                case "storage":
                    Process.Start(new ProcessStartInfo(Data) { UseShellExecute = true });
                    break;
                case "chooseMediaTools":
                    using (var folder = new FolderBrowserDialog {
                        Description = "Choose the folder containing ffmpeg.exe and ffprobe.exe.",
                        SelectedPath = configuredMediaTools ?? (await GetMediaTools()).Directory ?? "",
                        ShowNewFolderButton = false })
                        if (folder.ShowDialog(this) == DialogResult.OK) await SetMediaToolsSetting(folder.SelectedPath);
                    break;
                case "clearMediaTools":
                    await SetMediaToolsSetting(null);
                    break;
                case "retryMediaTools":
                    mediaToolsCheck = null;
                    await GetMediaTools();
                    break;
                case "openMediaToolsDownload":
                    Process.Start(new ProcessStartInfo("https://www.gyan.dev/ffmpeg/builds/") { UseShellExecute = true });
                    break;
                case "status":
                    var media = await GetMediaTools();
                    var obs = Process.GetProcessesByName("obs64");
                    using (var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                        data = new { obs = obs.Length > 0, tools = media.Directory != null, mediaToolsVersion = media.Version, mediaToolsMessage = media.Message, mediaToolsConfigured = !String.IsNullOrEmpty(configuredMediaTools),
                            startup = key != null && key.GetValue("CueMinta Studio") != null };
                    foreach (var process in obs) process.Dispose();
                    break;
                default: throw new InvalidOperationException("This action is unavailable.");
            }
            Push(new { type = "reply", id, data });
        }
        catch (Exception ex) { Push(new { type = "reply", id, error = ex.Message }); }
    }

    bool RegisterConfiguredKey(Dictionary<string,object> msg,int id,string keyName,string modifiersName)
    {
        uint key=(uint)Num(msg,keyName), mods=(uint)Num(msg,modifiersName);
        if(mods<1||mods>15||!((key>=48&&key<=57)||(key>=65&&key<=90)||(key>=112&&key<=123)))return false;
        return RegisterHotKey(Handle,id,0x4000|mods,key);
    }

    StudioUpdates.Release checkedRelease;
    bool updateDownloading;

    async Task<string> DownloadConfirmedUpdate()
    {
        var release = checkedRelease;
        if (updateDownloading || release == null || release.Archive == null)
            throw new InvalidOperationException("Check for an update with a verified portable ZIP first.");

        updateDownloading = true;
        try
        {
            if (MessageBox.Show(this, "Download CueMinta Studio " + release.Version +
                " portable ZIP from GitHub and verify its SHA-256 checksum? Extract it to a new folder and open CueMinta Studio.exe.",
                "Download CueMinta Studio update", MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK)
                return null;
            return await StudioUpdates.Download(release, Data);
        }
        finally { updateDownloading = false; }
    }

    static string TextOf(Dictionary<string,object> msg, string key)
    {
        object value;
        return msg.TryGetValue(key,out value) ? Convert.ToString(value,CultureInfo.InvariantCulture) : "";
    }

    static double Num(Dictionary<string,object> msg, string key)
    {
        double value;
        if (!Double.TryParse(TextOf(msg,key), NumberStyles.Float, CultureInfo.InvariantCulture, out value) || Double.IsNaN(value) ||
            Double.IsInfinity(value) || value < 0 || value > Int32.MaxValue)
            throw new ArgumentException("Enter a valid value for " + key + ".");
        return value;
    }

    string configuredMediaTools;
    string MediaToolsSetting { get { return Path.Combine(Data,"ffmpeg-directory.txt"); } }

    void ReadMediaToolsSetting()
    {
        try { configuredMediaTools = File.ReadAllText(MediaToolsSetting).Trim(); }
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
    }

    sealed class MediaTools
    {
        internal string Directory, Version, Message;
    }

    Task<MediaTools> mediaToolsCheck;

    async Task SetMediaToolsSetting(string folder)
    {
        if (folder == null)
        {
            File.Delete(MediaToolsSetting);
            configuredMediaTools = null;
            mediaToolsCheck = null;
            return;
        }
        folder = Path.GetFullPath(folder);
        var verified = await CheckMediaTools(folder);
        File.WriteAllText(MediaToolsSetting,folder);
        configuredMediaTools = folder;
        mediaToolsCheck = Task.FromResult(verified);
    }

    static bool HasMediaTools(string path)
    {
        return File.Exists(Path.Combine(path,"ffmpeg.exe")) && File.Exists(Path.Combine(path,"ffprobe.exe"));
    }

    Task<MediaTools> GetMediaTools()
    {
        if (mediaToolsCheck == null ||
            (mediaToolsCheck.Status == TaskStatus.RanToCompletion && mediaToolsCheck.Result.Directory != null &&
                !HasMediaTools(mediaToolsCheck.Result.Directory)))
            mediaToolsCheck = DiscoverMediaTools();
        return mediaToolsCheck;
    }

    async Task<MediaTools> DiscoverMediaTools()
    {
        var candidates = new[] { configuredMediaTools, Environment.GetEnvironmentVariable("CUEMINTA_FFMPEG_DIR"), Path.Combine(root,"tools") }
            .Concat((Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator));
        string problem = null;
        var checkedDirectories = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var candidate in candidates)
        {
            string directory = (candidate ?? "").Trim().Trim('"').Replace('/','\\');
            if (directory.Length < 3 || !(directory.Substring(1,2) == ":\\" || directory.StartsWith(@"\\",StringComparison.Ordinal)))
                continue;
            try
            {
                directory = Path.GetFullPath(directory);
                if (checkedDirectories.Add(directory) && HasMediaTools(directory))
                    return await CheckMediaTools(directory);
            }
            catch (ArgumentException) {}
            catch (NotSupportedException) {}
            catch (Exception ex)
            {
                if (!(ex is IOException || ex is InvalidOperationException || ex is System.ComponentModel.Win32Exception)) throw;
                if (problem == null) problem = ex.Message;
            }
        }
        return new MediaTools { Message = problem ?? "Install FFmpeg and select the folder containing both executables." };
    }

    static async Task<MediaTools> CheckMediaTools(string folder)
    {
        if (!HasMediaTools(folder))
            throw new InvalidOperationException("Choose the folder containing both ffmpeg.exe and ffprobe.exe.");
        string ffmpeg = Path.Combine(folder,"ffmpeg.exe"), ffprobe = Path.Combine(folder,"ffprobe.exe");
        string ffmpegVersion = ReadToolVersion(await RunMediaCheck(ffmpeg,"-version"),"ffmpeg");
        string ffprobeVersion = ReadToolVersion(await RunMediaCheck(ffprobe,"-version"),"ffprobe");
        if (!String.Equals(ffmpegVersion,ffprobeVersion,StringComparison.Ordinal))
            throw new InvalidOperationException("FFmpeg and FFprobe report different versions. Extract both tools from the same download.");
        try
        {
            await RunMediaCheck(ffmpeg,"-hide_banner -v error -nostdin -f lavfi -i color=size=64x64:rate=24 " +
                "-f lavfi -i anullsrc=r=44100:cl=stereo -t 0.12 -vf scale=64:64:reset_sar=1 " +
                "-threads:v 1 -c:v libx264 -c:a aac -f null -");
        }
        catch (InvalidOperationException ex)
        {
            throw new InvalidOperationException("This FFmpeg build could not encode H.264 and AAC with the required scale filter. Try a Windows release essentials build.",ex);
        }
        return new MediaTools { Directory = folder, Version = ffmpegVersion };
    }

    static string ReadToolVersion(string output,string tool)
    {
        var match = System.Text.RegularExpressions.Regex.Match(output,@"(?m)^" + tool + @" version ([^\s]+)");
        if (!match.Success) throw new InvalidOperationException("Could not identify the " + tool + " version.");
        return match.Groups[1].Value;
    }

    static async Task<string> RunMediaCheck(string executable,string arguments)
    {
        using (var process = Process.Start(StartInfo(executable,arguments)))
        {
            var output = process.StandardOutput.ReadToEndAsync();
            var error = process.StandardError.ReadToEndAsync();
            if (!await Task.Run(() => process.WaitForExit(6000)))
            {
                try { process.Kill(); } catch (InvalidOperationException) {}
                throw new InvalidOperationException("The FFmpeg compatibility check timed out.");
            }
            string result = await output;
            await error;
            if (process.ExitCode != 0) throw new InvalidOperationException("An FFmpeg compatibility command failed.");
            return result;
        }
    }

    string Tool(string name)
    {
        if (mediaToolsCheck != null && mediaToolsCheck.Status == TaskStatus.RanToCompletion)
        {
            string directory = mediaToolsCheck.Result.Directory;
            if (directory != null && HasMediaTools(directory)) return Path.Combine(directory,name + ".exe");
        }
        throw new FileNotFoundException("Set up FFmpeg in Settings → FFmpeg to work with local recordings.");
    }

    static string Quote(string value) { return "\"" + value.Replace("\"","\\\"") + "\""; }
    static string Literal(string value) { return "'" + value.Replace("'","''") + "'"; }
    static string Number(double value) { return value.ToString("0.######",CultureInfo.InvariantCulture); }

    async Task<object> Describe(string path)
    {
        path = Path.GetFullPath(path);
        if (!File.Exists(path)) throw new FileNotFoundException("The recording is missing.");
        await GetMediaTools();
        var output = await Run(Tool("ffprobe"), "-v error -select_streams V:0 -show_streams -show_format -of json " + Quote(path));
        var info = json.Deserialize<Probe>(output);
        if (info.streams == null || info.streams.Length == 0) throw new InvalidOperationException("This file has no readable video.");
        var stream = info.streams[0];
        bool rotated = stream.side_data_list != null && stream.side_data_list.Any(s => Math.Abs(s.rotation % 180) == 90);
        double seconds;
        Double.TryParse(info.format.duration,NumberStyles.Float,CultureInfo.InvariantCulture,out seconds);
        double rate = 30;
        var fraction = (stream.avg_frame_rate ?? "").Split('/');
        double numerator, denominator;
        if (fraction.Length == 2 && Double.TryParse(fraction[0],out numerator) && Double.TryParse(fraction[1],out denominator) && numerator > 0 && denominator > 0)
            rate = numerator / denominator;
        return new { path, name = Path.GetFileNameWithoutExtension(path), url = MediaUrl(path), duration = seconds, fps = rate, bytes = new FileInfo(path).Length,
            width = rotated ? stream.height : stream.width, height = rotated ? stream.width : stream.height };
    }

    sealed class Probe {
        public StreamInfo[] streams {get;set;}
        public FormatInfo format {get;set;}
    }
    sealed class StreamInfo {
        public int width {get;set;}
        public int height {get;set;}
        public string avg_frame_rate {get;set;}
        public SideData[] side_data_list {get;set;}
    }
    sealed class FormatInfo { public string duration {get;set;} }
    sealed class SideData { public int rotation {get;set;} }

    readonly System.Threading.SemaphoreSlim frames = new System.Threading.SemaphoreSlim(1,1);
    readonly Dictionary<string,Queue<string>> previewFiles = new Dictionary<string,Queue<string>>();

    void TrackPreviewFile(string path,string purpose)
    {
        int limit = purpose == "preview" ? 8 : purpose == "strip" ? 24 : purpose == "thumb" ? 128 : purpose == "proxy" ? 3 : 8;
        Queue<string> files;
        if(!previewFiles.TryGetValue(purpose,out files))
        {
            files=new Queue<string>();
            previewFiles.Add(purpose,files);
        }
        files.Enqueue(path);
        for(int attempt=files.Count;files.Count>limit && attempt>0;attempt--)
        {
            var oldest=files.Dequeue();
            try { File.Delete(oldest); }
            catch(IOException){files.Enqueue(oldest);}
            catch(UnauthorizedAccessException){files.Enqueue(oldest);}
        }
    }

    async Task<string> Frame(string path, double position, string purpose)
    {
        if (!File.Exists(path)) throw new FileNotFoundException("The recording is missing.");
        await frames.WaitAsync();
        try
        {
            string name = Guid.NewGuid().ToString("N") + ".jpg";
            string image = Path.Combine(staging,name);
            await Run(Tool("ffmpeg"), "-hide_banner -v error -nostdin -ss " + Number(position) + " -i " + Quote(path) +
                " -map 0:V:0 -frames:v 1 -vf scale=960:960:force_original_aspect_ratio=decrease -q:v 3 -update 1 " + Quote(image));
            if (!File.Exists(image)) throw new InvalidOperationException("No frame at that position.");
            TrackPreviewFile(image,purpose=="strip"||purpose=="thumb"?purpose:"preview");
            return "https://preview.cueminta.test/" + name;
        }
        finally { frames.Release(); }
    }

    readonly System.Threading.SemaphoreSlim previewVideo = new System.Threading.SemaphoreSlim(1,1);
    async Task<string> PreviewVideo(string path, double position, double length)
    {
        if (!File.Exists(path)) throw new FileNotFoundException("The recording is missing.");
        if (length <= 0 || length > 90) throw new ArgumentException("Playback previews must be between 0 and 90 seconds.");
        await previewVideo.WaitAsync();
        string name = Guid.NewGuid().ToString("N") + ".mp4";
        string video = Path.Combine(staging,name);
        try
        {
            await Run(Tool("ffmpeg"), "-hide_banner -v error -nostdin -ss " + Number(position) + " -i " + Quote(path) +
                " -t " + Number(length) + " -map 0:V:0 -map 0:a:0? -vf scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2" +
                " -threads:v 2 -filter_threads 2 -pix_fmt yuv420p -c:v libx264 -preset ultrafast -crf 26 -c:a aac -movflags +faststart " + Quote(video));
            if (!File.Exists(video) || new FileInfo(video).Length < 1024) throw new InvalidOperationException("No playable video at that time.");
            TrackPreviewFile(video,"proxy");
            return "https://preview.cueminta.test/" + name;
        }
        catch
        {
            try { if (File.Exists(video)) File.Delete(video); } catch (IOException) {}
            throw;
        }
        finally { previewVideo.Release(); }
    }

    static void OpenFile(string path, bool location)
    {
        if (!File.Exists(path)) throw new FileNotFoundException("This file is no longer available.");
        string extension = Path.GetExtension(path).ToLowerInvariant();
        if (!new[] {".mp4",".mkv",".mov",".webm",".avi",".m4v",".mpeg",".ts",".mpg",".m4a",".png"}.Contains(extension))
            throw new InvalidOperationException("Choose a video file.");
        Process.Start(location ? new ProcessStartInfo("explorer.exe","/select," + Quote(path)) { UseShellExecute = true }
            : new ProcessStartInfo(path) { UseShellExecute = true });
    }

    static ProcessStartInfo StartInfo(string executable, string arguments)
    {
        return new ProcessStartInfo(executable, arguments) { UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true };
    }

    static async Task<string> Run(string executable, string arguments)
    {
        using (var process = Process.Start(StartInfo(executable,arguments)))
        {
            var errors = process.StandardError.ReadToEndAsync();
            string result = await process.StandardOutput.ReadToEndAsync();
            await Task.Run(() => process.WaitForExit());
            string error = await errors;
            if (process.ExitCode != 0) throw new InvalidOperationException(error.Trim());
            return result;
        }
    }

    static string CropOf(Dictionary<string,object> msg, string key)
    {
        string value = TextOf(msg,key);
        var parts = value.Split(',');
        if (parts.Length != 4 || parts.Any(p => !System.Text.RegularExpressions.Regex.IsMatch(p,@"^\d{1,7}$")))
            throw new ArgumentException("Select the video regions before exporting.");
        return value;
    }

    sealed class ExportReceipt
    {
        public string Path { get; set; }
        public string Mode { get; set; }
        public string Encoder { get; set; }
        public double? ActualStart { get; set; }
        public long Bytes { get; set; }
        public long WriteTicks { get; set; }
    }

    string ReceiptPath(string job)
    {
        Guid id;
        return Guid.TryParse(job,out id) ? Path.Combine(Data,"ExportReceipts",id.ToString("N")+".json") : null;
    }

    void WriteExportReceipt(string job,string output,string mode,string encoder,double? actualStart)
    {
        string path=ReceiptPath(job);
        if(path==null)return;
        string temporary=path+".new";
        try
        {
            var file=new FileInfo(output);
            var receipt=new ExportReceipt { Path=file.FullName,Mode=mode,Encoder=encoder,ActualStart=actualStart,
                Bytes=file.Length,WriteTicks=file.LastWriteTimeUtc.Ticks };
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(temporary,json.Serialize(receipt));
            if(File.Exists(path))File.Replace(temporary,path,null);
            else File.Move(temporary,path);
        }
        catch(IOException){}
        catch(UnauthorizedAccessException){}
    }

    object ReadExportReceipt(string job,string output,string mode)
    {
        try
        {
            string path=ReceiptPath(job);
            if(path==null||!File.Exists(path))return null;
            var receipt=json.Deserialize<ExportReceipt>(File.ReadAllText(path));
            var file=new FileInfo(output);
            if(receipt==null||!file.Exists||!String.Equals(receipt.Path,file.FullName,StringComparison.OrdinalIgnoreCase)||
                receipt.Mode!=(String.IsNullOrEmpty(mode)?"render":mode)||receipt.Bytes!=file.Length||
                receipt.WriteTicks!=file.LastWriteTimeUtc.Ticks)return null;
            return new { encoder=receipt.Encoder,actualStart=receipt.ActualStart };
        }
        catch(IOException){return null;}
        catch(UnauthorizedAccessException){return null;}
        catch(ArgumentException){return null;}
        catch(InvalidOperationException){return null;}
    }

    void RecoverTemporaryFiles()
    {
        string journal = Path.Combine(Data,"render-journal.json");
        try
        {
            if (File.Exists(journal))
            {
                foreach (var path in json.Deserialize<string[]>(File.ReadAllText(journal)) ?? new string[0])
                {
                    if (Path.IsPathRooted(path) && System.Text.RegularExpressions.Regex.IsMatch(
                        Path.GetFileName(path),@"^\.cueminta-[0-9a-f]{32}\.(mp4|m4a)$"))
                    {
                        renderJournal.Add(path);
                        CleanRenderFile(path);
                    }
                }
                SaveRenderJournal();
            }
            string previews = Path.Combine(Data,"Previews");
            if (!Directory.Exists(previews)) return;
            foreach (var folder in Directory.EnumerateDirectories(previews))
            {
                Guid parsed;
                if (!Guid.TryParseExact(Path.GetFileName(folder),"N",out parsed) ||
                    Directory.GetLastWriteTimeUtc(folder)>DateTime.UtcNow.AddDays(-1) ||
                    (File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0) continue;
                foreach (var file in Directory.EnumerateFiles(folder))
                    if (System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(file),@"^[a-f0-9]{32}\.(jpg|png|mp4)$"))
                        try { File.Delete(file); } catch (IOException) {}
                try { Directory.Delete(folder); } catch (IOException) {}
            }
        }
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
        catch (ArgumentException) {}
        catch (InvalidOperationException) {}
    }

    void CleanRenderFile(string temporary)
    {
        try { File.Delete(temporary); renderJournal.Remove(temporary); }
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
    }

    void SaveRenderJournal()
    {
        string path = Path.Combine(Data,"render-journal.json");
        string next = path + ".new";
        try
        {
            if (renderJournal.Count==0) { File.Delete(path); return; }
            File.WriteAllText(next,json.Serialize(renderJournal.ToArray()));
            if (File.Exists(path)) File.Replace(next,path,null);
            else File.Move(next,path);
        }
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
    }

    async Task SaveStill(string source,string destination,double time)
    {
        string output=Path.GetFullPath(destination);
        if(Path.GetExtension(output).ToLowerInvariant()!=".png"||File.Exists(output))throw new InvalidOperationException("Choose a new PNG filename.");
        string temporary=Path.Combine(Path.GetDirectoryName(output),".cueminta-"+Guid.NewGuid().ToString("N")+".png");
        try
        {
            await Run(Tool("ffmpeg"),"-v error -nostdin -n -ss "+Number(time)+" -i "+Quote(Path.GetFullPath(source))+
                " -map 0:V:0 -frames:v 1 -update 1 "+Quote(temporary));
            if(!File.Exists(temporary))throw new InvalidOperationException("No video frame at that time.");
            File.Move(temporary,output);
        }
        finally {try{File.Delete(temporary);}catch(IOException){}}
    }

    async Task<string> Waveform(string path,double position,double duration)
    {
        if (!File.Exists(path)) throw new FileNotFoundException("The recording is missing.");
        if (duration <= 0 || duration > 120) throw new ArgumentException("Select up to two minutes for a waveform.");
        await frames.WaitAsync();
        try
        {
            string image = Guid.NewGuid().ToString("N") + ".png";
            string output = Path.Combine(staging,image);
            await Run(Tool("ffmpeg"), "-v error -nostdin -n -ss " + Number(position) + " -t " + Number(duration) +
                " -i " + Quote(path) + " -filter_complex " + Quote("aformat=channel_layouts=mono,showwavespic=s=920x115:colors=0xff365b") +
                " -frames:v 1 -update 1 " + Quote(output));
            if (!File.Exists(output)) throw new InvalidOperationException("No audio waveform is available for this range.");
            TrackPreviewFile(output,"waveform");
            return "https://preview.cueminta.test/"+image;
        }
        finally {frames.Release();}
    }

    static async Task StopRenderTree(Process process)
    {
        if (process.HasExited) return;
        using (var kill = Process.Start(new ProcessStartInfo("taskkill.exe","/PID " + process.Id + " /T /F")
            { CreateNoWindow=true, UseShellExecute=false }))
            await Task.Run(() => kill.WaitForExit());
    }

    async Task Export(Dictionary<string,object> msg)
    {
        if (activeRenders.Count >= 3) throw new InvalidOperationException("Too many simultaneous exports.");
        string encoder = TextOf(msg,"encoder"), layout = TextOf(msg,"layout"), framing = TextOf(msg,"framing");
        string output = Path.GetFullPath(TextOf(msg,"output"));
        string input = Path.GetFullPath(TextOf(msg,"path"));
        string job = TextOf(msg,"job");
        double duration = Num(msg,"duration");
        string mode = TextOf(msg,"mode");
        if (mode == "") mode = "render";
        if (!new[] {"render","instant","audio"}.Contains(mode)) throw new ArgumentException("Invalid export mode.");
        double width = mode == "render" ? Num(msg,"width") : 1080;
        double height = mode == "render" ? Num(msg,"height") : 1920;
        double threads = TextOf(msg,"threads") == "" ? 0 : Num(msg,"threads");
        if (threads > 64) throw new ArgumentException("CPU limit must be between 0 and 64 threads.");
        var directory = Path.GetDirectoryName(output);
        if (!Directory.Exists(directory)) throw new DirectoryNotFoundException("Choose an existing export folder.");
        var diskRoot = Path.GetPathRoot(directory);
        if (diskRoot.Length == 3)
        {
            var drive = new DriveInfo(diskRoot);
            double estimate = mode == "audio" ? duration*24000 : duration*Math.Max(200000,width*height*0.7);
            if (mode == "instant" && File.Exists(input)) estimate = new FileInfo(input).Length *
                Math.Min(1,(duration+5)/Math.Max(duration,Num(msg,"sourceDuration")));
            if (drive.IsReady && drive.AvailableFreeSpace < estimate + 32*1024*1024)
                throw new IOException("Low disk space. Choose another export folder.");
        }
        Guid renderTemp = Guid.NewGuid();
        if (activeRenders.ContainsKey(job)) throw new InvalidOperationException("This export is already running.");
        string temporary = Path.Combine(Path.GetDirectoryName(output),".cueminta-" + renderTemp.ToString("N") + (mode == "audio" ? ".m4a" : ".mp4"));
        string command = "& " + Literal(Path.Combine(root,"Export-CueMintaClip.ps1")) + " -InputFile " + Literal(input) + " -OutputFile " + Literal(output) +
            " -StartSeconds " + Number(Num(msg,"start")) + " -DurationSeconds " + Number(duration) + " -Facecam " + CropOf(msg,"face") +
            " -Gameplay " + CropOf(msg,"game") + " -OutputWidth " + Number(width) + " -OutputHeight " + Number(height) +
            " -Layout " + Literal(layout) + " -Framing " + Literal(framing) + " -Encoder " + Literal(encoder) + " -JobId " + Literal(renderTemp.ToString()) + " -ReportProgress";
        command += " -Mode " + Literal(mode) + " -Threads " + Number(threads) + " -EncoderCacheDirectory " + Literal(Path.Combine(Data,"Encoder Profiles"));
        if (layout == "dual" && mode == "render") command += " -Facecam2 " + CropOf(msg,"face2");
        if (layout == "custom" && mode == "render")
        {
            command += " -TemplateGame " + CropOf(msg,"templateGame");
            if (TextOf(msg,"templateFace") != "") command += " -TemplateFace " + CropOf(msg,"templateFace");
        }
        if (TextOf(msg,"faceSize") != "") command += " -FaceSize " + Number(Num(msg,"faceSize"));
        if (TextOf(msg,"faceX") != "") command += " -FaceX " + Number(Num(msg,"faceX"));
        if (TextOf(msg,"faceY") != "") command += " -FaceY " + Number(Num(msg,"faceY"));
        if (TextOf(msg,"rotation") != "") command += " -Rotation " + Number(Num(msg,"rotation"));
        if (TextOf(msg,"mirror") == "True") command += " -Mirror";
        command += " -ToolsDirectory " + Literal(Path.GetDirectoryName(Tool("ffmpeg")));
        string sequenceManifest = null;
        object sequence;
        if (msg.TryGetValue("sequence",out sequence) && sequence != null)
        {
            if (mode != "render") throw new ArgumentException("Sequences require video export.");
            sequenceManifest = Path.Combine(staging,"sequence-" + renderTemp.ToString("N") + ".json");
            File.WriteAllText(sequenceManifest,json.Serialize(sequence));
            command += " -SequenceManifest " + Literal(sequenceManifest);
        }
        command = "try { " + command + " } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }";
        string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(command));
        Process process;
        try { process = Process.Start(StartInfo("powershell.exe","-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -EncodedCommand " + encoded)); }
        catch { if (sequenceManifest != null) CleanRenderFile(sequenceManifest); throw; }
        var active = new ActiveRender { Process=process };
        activeRenders.Add(job,active);
        renderJournal.Add(temporary);
        SaveRenderJournal();
        string actualEncoder = "";
        double? actualStart = null;
        bool stalled = false;
        long lastMediaTime = -1;
        var inactivity = Stopwatch.StartNew();
        try
        {
            var errors = process.StandardError.ReadToEndAsync();
            while (true)
            {
                var next = process.StandardOutput.ReadLineAsync();
                using (var deadline = new System.Threading.CancellationTokenSource())
                {
                    var timeout = Task.Delay(TimeSpan.FromMinutes(3), deadline.Token);
                    if (await Task.WhenAny(next,timeout) != next && !process.HasExited)
                    {
                        stalled = true;
                        await StopRenderTree(process);
                    }
                    deadline.Cancel();
                }
                string line = await next;
                if (line == null) break;
                double reportedStart;
                if (line.StartsWith("ActualStart: ") && Double.TryParse(line.Substring(13),NumberStyles.Float,CultureInfo.InvariantCulture,out reportedStart))
                    actualStart = reportedStart;
                long micro;
                if (line.StartsWith("out_time_us=") && Int64.TryParse(line.Substring(12),out micro))
                {
                    if(micro!=lastMediaTime){lastMediaTime=micro;inactivity.Restart();}
                    else if(inactivity.Elapsed>=TimeSpan.FromMinutes(3)&&!process.HasExited){stalled=true;await StopRenderTree(process);}
                    Push(new { type = "progress", job, progress = Math.Max(0,Math.Min(0.99,micro / (duration * 1000000))) });
                }
                if (line.StartsWith("Encoder: ")) actualEncoder = line.Substring(9);
            }
            await Task.Run(() => process.WaitForExit());
            string diagnostics = await errors;
            try { File.WriteAllText(Path.Combine(Data,"last-render.log"),diagnostics.Length > 65536 ?
                diagnostics.Substring(diagnostics.Length-65536) : diagnostics); } catch (IOException) {}
            if (process.ExitCode == 0 && File.Exists(output))
            {
                WriteExportReceipt(job,output,mode,actualEncoder,actualStart);
                completedClip = output;
                Push(new { type = "complete", job, output, actualStart, encoder = actualEncoder });
                if (mini || !Visible) tray.ShowBalloonTip(5000,"Your clip is ready",Path.GetFileName(output),ToolTipIcon.Info);
            }
            else
            {
                string error = active.Cancelled ? "Export cancelled." : stalled ? "Export stalled and was stopped. Retry the job." : "Could not export this clip. Check the range, source and destination.";
                var last = System.Text.RegularExpressions.Regex.Matches(diagnostics, "<S S=\"Error\">([^<]*)");
                if (!active.Cancelled && last.Count > 0)
                    error += " " + System.Net.WebUtility.HtmlDecode(last[last.Count-1].Groups[1].Value).Replace("_x000D__x000A_"," ").Trim();
                Push(new { type = "failed", job, cancelled = active.Cancelled, error });
            }
        }
        finally
        {
            activeRenders.Remove(job);
            process.Dispose();
            CleanRenderFile(temporary);
            if (sequenceManifest != null) { CleanRenderFile(sequenceManifest); CleanRenderFile(sequenceManifest+".filter"); }
            SaveRenderJournal();
        }
    }
}
