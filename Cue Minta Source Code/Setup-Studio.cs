using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class StudioSetup
{
    const string Name="CueMinta Studio";
    const string RuntimeId=@"Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    const string RuntimeFile="MicrosoftEdgeWebView2RuntimeInstallerX64.exe";

    [STAThread]
    static int Main(string[] args)
    {
        bool verify = args.Length == 1 && args[0] == "--verify-package";
        bool quiet = args.Length == 1 && (args[0] == "/quiet" || args[0] == "/silent");
        if (args.Length > 0 && !verify && !quiet) return 2;
        try
        {
            if(!Environment.Is64BitOperatingSystem)throw new InvalidOperationException("CueMinta Studio requires 64-bit Windows.");
            using(var payload=Assembly.GetExecutingAssembly().GetManifestResourceStream("CueMinta.Payload"))
            using(var entries=new ZipArchive(payload,ZipArchiveMode.Read))
            {
                foreach(var required in new[]{"CueMinta Studio.exe","WebView2Loader.dll","Microsoft.Web.WebView2.Core.dll",
                    "Microsoft.Web.WebView2.WinForms.dll","QRCoder.dll","ui/index.html","Export-CueMintaClip.ps1",
                    "ui/clip-sequence.js","ui/editor-workflows.js","Sequence-CueMinta.ps1"})
                    if(entries.GetEntry(required)==null)throw new InvalidDataException("The setup file is missing "+required+".");
                foreach (var entry in entries.Entries)
                {
                    var name = entry.FullName.Replace('\\','/').Split('/').LastOrDefault();
                    if (String.Equals(name,"ffmpeg.exe",StringComparison.OrdinalIgnoreCase) ||
                        String.Equals(name,"ffprobe.exe",StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("This setup must omit bundled FFmpeg.");
                }
                if (verify)
                {
                    foreach (var entry in entries.Entries)
                    using (var input = entry.Open())
                        input.CopyTo(Stream.Null);
                    using (var uninstaller = Assembly.GetExecutingAssembly().GetManifestResourceStream("CueMinta.Uninstall"))
                    {
                        if (uninstaller == null || uninstaller.Length == 0) throw new InvalidDataException("The setup is missing its uninstaller.");
                    }
                    return 0;
                }
                if(!quiet && MessageBox.Show("Install CueMinta Studio " + ReleaseInfo.Version + " for this Windows account?","CueMinta Studio Setup",
                    MessageBoxButtons.OKCancel,MessageBoxIcon.Information)!=DialogResult.OK)return 0;

                using(var mutex=new Mutex(false,@"Local\CueMinta.Studio.Unified"))
                {
                    bool acquired;
                    try{acquired=mutex.WaitOne(0);}catch(AbandonedMutexException){acquired=true;}
                    if(!acquired)throw new InvalidOperationException("Exit CueMinta Studio from the system tray before installing.");
                    try{Install(entries);}finally{mutex.ReleaseMutex();}
                }
            }
            if(!quiet && MessageBox.Show("CueMinta Studio is installed. Open it now?","CueMinta Studio Setup",MessageBoxButtons.YesNo,
                MessageBoxIcon.Information)==DialogResult.Yes)
                Process.Start(new ProcessStartInfo(Path.Combine(InstallPath(),"CueMinta Studio.exe")){UseShellExecute=true});
            return 0;
        }
        catch(Exception ex)
        {
            if(!verify && !quiet)MessageBox.Show(ex.Message,"CueMinta Studio Setup",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }

    static string InstallPath()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs",Name);
    }

    static bool HasRuntime()
    {
        foreach(var hive in new[]{RegistryHive.CurrentUser,RegistryHive.LocalMachine})
        foreach(var view in new[]{RegistryView.Registry32,RegistryView.Registry64})
        using(var root=RegistryKey.OpenBaseKey(hive,view))
        using(var key=root.OpenSubKey(RuntimeId))
        {
            Version pv;
            if(key!=null&&Version.TryParse(Convert.ToString(key.GetValue("pv")),out pv)&&pv>new Version(0,0,0,0))return true;
        }
        return false;
    }

    static void Install(ZipArchive entries)
    {
        string install=InstallPath(), parent=Path.GetDirectoryName(install), id=Guid.NewGuid().ToString("N");
        Directory.CreateDirectory(parent);
        string staging=Path.Combine(parent,Name+".Setup."+id), backup=Path.Combine(parent,Name+".Previous."+id);
        Directory.CreateDirectory(staging);

        try
        {
            if(!HasRuntime())
            {
                string runtime=Path.Combine(staging,RuntimeFile);
                var bundledRuntime = entries.GetEntry(RuntimeFile);
                if (bundledRuntime == null)
                    throw new InvalidOperationException("Microsoft Edge WebView2 Runtime is required. Install the free Evergreen x64 Runtime from Microsoft, then run CueMinta Studio Setup again.");
                bundledRuntime.ExtractToFile(runtime);
                using(var process=Process.Start(new ProcessStartInfo(runtime,"/silent /install"){UseShellExecute=true}))
                {
                    process.WaitForExit();
                    if(!HasRuntime())throw new InvalidOperationException("WebView2 Runtime installation did not complete. Code "+process.ExitCode+".");
                }
                File.Delete(runtime);
            }
            var installed = new System.Collections.Generic.List<string>();
            string root=Path.GetFullPath(staging)+Path.DirectorySeparatorChar;
            foreach(var entry in entries.Entries)
            {
                if(entry.FullName==RuntimeFile||entry.Name=="")continue;
                string target=Path.GetFullPath(Path.Combine(staging,entry.FullName));
                if(!target.StartsWith(root,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("Unexpected setup file path.");
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                entry.ExtractToFile(target);
                installed.Add(entry.FullName);
            }
            File.WriteAllLines(Path.Combine(staging,StudioUninstall.Manifest),installed);
            string uninstall = PrepareUninstaller();
            Promote(staging,install,backup,Directory.Move,Directory.Exists);
            RegisterUninstaller(uninstall,install);
            RemoveSetupFolder(backup,parent,Name+".Previous.");
            Shortcut(Path.Combine(install,"CueMinta Studio.exe"));
        }
        finally
        {
            RemoveSetupFolder(staging,parent,Name+".Setup.");
        }
    }

    static string PrepareUninstaller()
    {
        string directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),Name,"Maintenance");
        Directory.CreateDirectory(directory);
        string target = Path.Combine(directory,"Uninstall.exe");
        using (var input = Assembly.GetExecutingAssembly().GetManifestResourceStream("CueMinta.Uninstall"))
        using (var output = File.Create(target)) input.CopyTo(output);
        return target;
    }

    static void RegisterUninstaller(string target,string install)
    {
        string command = "\"" + target + "\"";
        using (var entry = Registry.CurrentUser.CreateSubKey(StudioUninstall.RegistryPath))
        {
            entry.SetValue("DisplayName",Name);
            entry.SetValue("Publisher",ReleaseInfo.Publisher);
            entry.SetValue("DisplayVersion",ReleaseInfo.Version);
            entry.SetValue("DisplayIcon",Path.Combine(install,"CueMinta Studio.exe"));
            entry.SetValue("InstallLocation",install);
            entry.SetValue("UninstallString",command);
            entry.SetValue("QuietUninstallString",command + " /quiet");
            entry.SetValue("NoModify",1);
            entry.SetValue("NoRepair",1);
        }
    }

    internal static void Promote(string staging,string install,string backup,Action<string,string> move,Func<string,bool> exists)
    {
        if(exists(install))move(install,backup);
        try { move(staging,install); }
        catch(Exception promotion)
        {
            if(exists(backup))
            {
                try { move(backup,install); }
                catch(Exception rollback)
                {
                    throw new IOException("Setup failed. The previous installation is preserved at " + backup + ".",
                        new AggregateException(promotion,rollback));
                }
            }
            throw;
        }
    }

    static void RemoveSetupFolder(string folder,string parent,string prefix)
    {
        try
        {
            var real=Path.GetFullPath(folder);
            if(Path.GetDirectoryName(real)==parent&&Path.GetFileName(real).StartsWith(prefix,StringComparison.Ordinal)&&Directory.Exists(real)&&
                (File.GetAttributes(real)&FileAttributes.ReparsePoint)==0) Directory.Delete(real,true);
        }
        catch(IOException){}
        catch(UnauthorizedAccessException){}
    }

    static void Shortcut(string target)
    {
        object shell=null,shortcut=null;
        try
        {
            shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            string path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),Name+".lnk");
            shortcut=shell.GetType().InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,shell,new object[]{path});
            shortcut.GetType().InvokeMember("TargetPath",BindingFlags.SetProperty,null,shortcut,new object[]{target});
            shortcut.GetType().InvokeMember("WorkingDirectory",BindingFlags.SetProperty,null,shortcut,new object[]{Path.GetDirectoryName(target)});
            shortcut.GetType().InvokeMember("Save",BindingFlags.InvokeMethod,null,shortcut,null);
        }
        catch(COMException){}
        finally{
            if(shortcut!=null&&Marshal.IsComObject(shortcut))Marshal.FinalReleaseComObject(shortcut);
            if(shell!=null&&Marshal.IsComObject(shell))Marshal.FinalReleaseComObject(shell);
        }
    }
}
