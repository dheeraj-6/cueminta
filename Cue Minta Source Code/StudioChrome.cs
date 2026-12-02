using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal sealed partial class StudioShell
{
    const int HitTransparent = -1, HitClient = 1, HitCaption = 2, HitMaxButton = 9;
    const int HitLeft = 10, HitRight = 11, HitTop = 12, HitTopLeft = 13, HitTopRight = 14;
    const int HitBottom = 15, HitBottomLeft = 16, HitBottomRight = 17;
    const int NcCalcSize = 0x0083, NcHitTest = 0x0084, NcMouseMove = 0x00A0, NcMouseLeave = 0x02A2;
    const int WindowPositionFrameChanged = 0x20;

    ChromePanel chrome;
    ChromeButton minimizeButton, maximizeButton, closeButton;
    bool chromeDark = true;
    Rectangle lastCutout;
    Size lastViewSize;
    Control clippedView;
    bool supportsWebDrag, lastSupportsWebDrag;

    [DllImport("user32.dll")]
    static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")]
    static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("user32.dll")]
    static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")]
    static extern bool TrackMouseEvent(ref MouseTracking tracking);

    [StructLayout(LayoutKind.Sequential)]
    struct MouseTracking
    {
        public int Size, Flags;
        public IntPtr Window;
        public int HoverTime;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct EdgeRect
    {
        public int Left, Top, Right, Bottom;
    }

    Color ChromeBackground { get { return chromeDark ? Color.FromArgb(23,25,29) : Color.FromArgb(240,241,244); } }
    Color ChromeText { get { return chromeDark ? Color.FromArgb(245,245,247) : Color.FromArgb(25,28,37); } }

    int ScaleChrome(int logical)
    {
        uint dpi = IsHandleCreated ? GetDpiForWindow(Handle) : 96;
        return (int)Math.Round(logical * Math.Max(dpi,96u) / 96.0);
    }

    void CreateChrome()
    {
        chrome = new ChromePanel(this);
        minimizeButton = new ChromeButton(this, "Minimize", 0);
        maximizeButton = new ChromeButton(this, "Maximize", 1);
        closeButton = new ChromeButton(this, "Close", 2);
        minimizeButton.Click += delegate { WindowState = FormWindowState.Minimized; };
        maximizeButton.Click += delegate { WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; };
        closeButton.Click += delegate { if (mini) RestoreStudio(null); else Close(); };
        chrome.Controls.Add(minimizeButton);
        chrome.Controls.Add(maximizeButton);
        chrome.Controls.Add(closeButton);
        Controls.Add(chrome);
        Resize += delegate { PositionChrome(); };
        SetChromeTheme(true);
    }

    void SetChromeTheme(bool dark)
    {
        chromeDark = dark;
        BackColor = ChromeBackground;
        if (chrome != null)
        {
            chrome.BackColor = ChromeBackground;
            chrome.Invalidate(true);
        }
        if (!IsHandleCreated) return;
        int immersive = dark ? 1 : 0;
        DwmSetWindowAttribute(Handle,20,ref immersive,4);
        int corners = 2;
        DwmSetWindowAttribute(Handle,33,ref corners,4);
        if (view != null && !view.IsDisposed) view.DefaultBackgroundColor = ChromeBackground;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        SetChromeTheme(chromeDark);
        SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,0x17 | WindowPositionFrameChanged);
        PositionChrome();
    }

    void PositionChrome()
    {
        if (chrome == null || IsDisposed) return;
        bool maximized = WindowState == FormWindowState.Maximized;
        int border = maximized ? 0 : ScaleChrome(6);
        if (Padding.All != border) Padding = new Padding(border);
        int width = ScaleChrome(44), height = ScaleChrome(29);
        bool full = !mini;
        chrome.Bounds = new Rectangle(Math.Max(border,ClientSize.Width-border-width*(full?3:1)),border,width*(full?3:1),height);
        minimizeButton.Bounds = new Rectangle(0,0,width,height);
        maximizeButton.Bounds = new Rectangle(width,0,width,height);
        closeButton.Bounds = new Rectangle(full?2*width:0,0,width,height);
        minimizeButton.Visible = maximizeButton.Visible = full;
        maximizeButton.AccessibleName = maximized ? "Restore down" : "Maximize";
        maximizeButton.Invalidate();
        if (view != null && !view.IsDisposed)
        {
            var cutout = new Rectangle(chrome.Left-view.Left,chrome.Top-view.Top,chrome.Width,chrome.Height);
            if (clippedView != view || lastCutout != cutout || lastViewSize != view.ClientSize || lastSupportsWebDrag != supportsWebDrag)
            {
                clippedView = view;
                lastCutout = cutout;
                lastViewSize = view.ClientSize;
                lastSupportsWebDrag = supportsWebDrag;
                var region = new Region(view.ClientRectangle);
                region.Exclude(cutout);
                if (!supportsWebDrag) region.Exclude(new Rectangle(0,0,view.Width,ScaleChrome(27)));
                var previous = view.Region;
                view.Region = region;
                if (previous != null) previous.Dispose();
            }
        }
        chrome.BringToFront();
    }

    static Point MessagePoint(IntPtr lParam)
    {
        long packed = lParam.ToInt64();
        return new Point(unchecked((short)(packed & 65535)),unchecked((short)((packed >> 16) & 65535)));
    }

    bool IsOverMaxButton(Point screen)
    {
        return !mini && chrome != null && chrome.IsHandleCreated && maximizeButton.Bounds.Contains(chrome.PointToClient(screen));
    }

    bool HandleChromeMessage(ref Message m)
    {
        if (m.Msg == NcCalcSize && m.WParam != IntPtr.Zero)
        {
            if (IsZoomed(m.HWnd))
            {
                var native = (EdgeRect)Marshal.PtrToStructure(m.LParam,typeof(EdgeRect));
                var proposed = Rectangle.FromLTRB(native.Left,native.Top,native.Right,native.Bottom);
                var area = Screen.FromRectangle(proposed).WorkingArea;
                var client = Rectangle.Intersect(proposed,area);
                if (!client.IsEmpty)
                {
                    native.Left=client.Left; native.Top=client.Top; native.Right=client.Right; native.Bottom=client.Bottom;
                    Marshal.StructureToPtr(native,m.LParam,false);
                }
            }
            m.Result = IntPtr.Zero;
            return true;
        }
        if (m.Msg == NcHitTest)
        {
            var screen = MessagePoint(m.LParam);
            var p = PointToClient(screen);
            int edge = ScaleChrome(6), width = ClientSize.Width, height = ClientSize.Height;
            int hit = HitClient;
            if (!IsZoomed(m.HWnd))
            {
                bool left=p.X<edge, right=p.X>=width-edge, top=p.Y<edge, bottom=p.Y>=height-edge;
                if (top) hit = left ? HitTopLeft : right ? HitTopRight : HitTop;
                else if (bottom) hit = left ? HitBottomLeft : right ? HitBottomRight : HitBottom;
                else if (left || right) hit = left ? HitLeft : HitRight;
            }
            if (hit == HitClient && IsOverMaxButton(screen)) hit = HitMaxButton;
            else if (hit == HitClient && (chrome == null || !chrome.Bounds.Contains(p)) && p.Y < edge + ScaleChrome(27))
                hit = HitCaption;
            m.Result = new IntPtr(hit);
            return true;
        }
        if (m.Msg == 0x02E0 || m.Msg == 0x0005)
        {
            if (IsHandleCreated && !IsDisposed)
                BeginInvoke((MethodInvoker)PositionChrome);
        }
        if (chrome != null && (m.Msg == NcMouseMove || m.Msg == NcMouseLeave))
        {
            bool hover = m.Msg == NcMouseMove && m.WParam.ToInt32() == HitMaxButton;
            maximizeButton.SetNativeHover(hover);
            if (hover)
            {
                var tracking = new MouseTracking { Size=Marshal.SizeOf(typeof(MouseTracking)), Flags=0x12, Window=m.HWnd };
                TrackMouseEvent(ref tracking);
            }
        }
        if (m.Msg == 0x00A1 && m.WParam.ToInt32() == HitMaxButton)
        {
            maximizeButton.PerformClick();
            return true;
        }
        return false;
    }

    sealed class ChromePanel : Panel
    {
        readonly StudioShell studio;
        internal ChromePanel(StudioShell studio) { this.studio=studio; }
        protected override void WndProc(ref Message m)
        {
            if (m.Msg==NcHitTest && studio.IsOverMaxButton(MessagePoint(m.LParam)))
                m.Result=new IntPtr(HitTransparent);
            else base.WndProc(ref m);
        }
    }

    sealed class ChromeButton : Button
    {
        readonly StudioShell studio;
        readonly int kind;
        bool hover, nativeHover;
        internal ChromeButton(StudioShell studio,string name,int kind)
        {
            this.studio=studio;
            this.kind=kind;
            AccessibleName=name;
            AccessibleRole=AccessibleRole.PushButton;
            TabStop=true;
            FlatStyle=FlatStyle.Flat;
            FlatAppearance.BorderSize=0;
            SetStyle(ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint,true);
        }
        internal void SetNativeHover(bool value)
        {
            if (nativeHover==value) return;
            nativeHover=value; Invalidate();
        }
        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); hover=true; Invalidate(); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); hover=false; Invalidate(); }
        protected override void WndProc(ref Message m)
        {
            if (m.Msg==NcHitTest && kind==1) m.Result=new IntPtr(HitTransparent);
            else base.WndProc(ref m);
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            bool hot=hover||nativeHover;
            var g=e.Graphics;
            var background=hot ? (kind==2 ? Color.FromArgb(196,43,28) :
                studio.chromeDark ? Color.FromArgb(47,50,57) : Color.FromArgb(221,225,232)) : studio.ChromeBackground;
            var foreground=hot && kind==2 ? Color.White : studio.ChromeText;
            g.Clear(background);
            g.SmoothingMode=SmoothingMode.AntiAlias;
            int scale=studio.ScaleChrome(10);
            float x=(Width-scale)/2f, y=(Height-scale)/2f;
            using (var pen=new Pen(foreground,Math.Max(1f,scale/10f)))
            {
                if (kind==0) g.DrawLine(pen,x,y+scale*.72f,x+scale,y+scale*.72f);
                else if (kind==2)
                {
                    g.DrawLine(pen,x,y,x+scale,y+scale);
                    g.DrawLine(pen,x+scale,y,x,y+scale);
                }
                else if (studio.WindowState==FormWindowState.Maximized)
                {
                    float offset=scale*.28f, side=scale-offset;
                    g.DrawLines(pen,new[] { new PointF(x+offset,y+offset),new PointF(x+offset,y),new PointF(x+scale,y),
                        new PointF(x+scale,y+side),new PointF(x+side,y+side) });
                    g.DrawRectangle(pen,x,y+offset,side,side);
                }
                else g.DrawRectangle(pen,x,y,scale,scale);
            }
            if (Focused && ShowFocusCues)
                ControlPaint.DrawFocusRectangle(g,Rectangle.Inflate(ClientRectangle,-3,-3),foreground,background);
        }
    }
}
