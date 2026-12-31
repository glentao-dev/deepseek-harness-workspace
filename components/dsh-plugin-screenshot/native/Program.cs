// DSH 截图命令行入口：一次性截图 + 全局热键常驻
// 一次截图:  Shot.exe --out x.png [--shot full|window] [--no-ui] [--clip]
// 热键常驻:  Shot.exe --hotkey [--out-dir D:\shots] [--hotkey-key ctrl+alt+a] [--notify]
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DshShot
{
    internal static class Dbg
    {
        public static void Log(string message)
        {
            try
            {
                string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "dsh-shot");
                Directory.CreateDirectory(dir);
                File.AppendAllText(Path.Combine(dir, "shot.log"), DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " " + message + Environment.NewLine);
            }
            catch { }
        }
    }

    internal static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            TryEnableDpi();
            Options o = Options.Parse(args);
            if (o.Hotkey) return RunDaemon(o);
            return RunOnce(o);
        }

        static void TryEnableDpi()
        {
            // 只做“系统级 DPI 感知”这一档：per-monitor v2 在部分混合 DPI 多屏 + .NET Framework
            // 组合下会让 GDI+ 的 Bitmap 创建失败（本机实测 2026-10-21：winexe 下 GDI+ 一般性错误）。
            try { Native.SetProcessDPIAware(); } catch { }
        }

        // ---------------------------------------------------------------- 一次性截图
        static int RunOnce(Options o)
        {
            try
            {
                if (o.Mode == "window" && !o.NoUi)
                {
                    using (Bitmap bmp = Grabber.ForegroundWindow())
                    {
                        if (bmp == null) return 3;
                        if (!string.IsNullOrEmpty(o.Out)) Save(bmp, o.Out);
                        if (o.Clip) Clipboard.SetImage(bmp);
                        return 0;
                    }
                }
                if (o.NoUi)
                {
                    Rectangle r = Grabber.VirtualBounds;
                    using (Bitmap bmp = Grabber.Copy(r))
                    {
                        if (!string.IsNullOrEmpty(o.Out)) Save(bmp, o.Out);
                        if (o.Clip) Clipboard.SetImage(bmp);
                        return 0;
                    }
                }
                return Interactive(o.Out);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("SHOT_ERROR: " + ex.Message);
                if (!string.IsNullOrEmpty(o.Out))
                {
                    try { File.WriteAllText(o.Out + ".error.txt", ex.ToString()); } catch { }
                }
                return 4;
            }
        }

        static int Interactive(string outPath)
        {
            Rectangle v = Grabber.VirtualBounds;
            Bitmap full = Grabber.Copy(v);
            using (OverlayForm f = new OverlayForm(full))
            {
                f._outPath = outPath;
                Dbg.Log("overlay show: handle=" + f.Handle + " bounds=" + f.Bounds + " visible=" + f.Visible);
                var dr = f.ShowDialog();
                Dbg.Log("overlay closed: dr=" + dr + " cancelled=" + f.Cancelled + " bmp=" + (f.ResultBitmap != null));
                if (f.Cancelled || f.ResultBitmap == null) return 2;
                if (!string.IsNullOrEmpty(outPath))
                {
                    Save(f.ResultBitmap, outPath);
                }
                return 0;
            }
        }

        static void Save(Bitmap bmp, string path)
        {
            string dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
            bmp.Save(path, ImageFormat.Png);
        }

        // ---------------------------------------------------------------- 热键常驻
        static int RunDaemon(Options o)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string dir = o.OutDir ?? Path.Combine(Path.GetTempPath(), "dsh-shots");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            using (DaemonForm d = new DaemonForm(dir, o.Key, o.Notify, o.OnSaved))
            {
                Application.Run(d);
            }
            return 0;
        }
    }

    internal sealed class DaemonForm : Form
    {
        readonly string _dir;
        readonly bool _notify;
        readonly string _onSaved;
        readonly NotifyIcon _tray;
        readonly MouseWand _wand;
        string _key;
        bool _busy;

        const int HOTKEY_ID = 0x5A11;

        public DaemonForm(string dir, string key, bool notify, string onSaved)
        {
            _dir = dir; _notify = notify; _onSaved = onSaved;
            _key = string.IsNullOrEmpty(key) ? "ctrl+alt+a" : key.ToLowerInvariant();

            ShowInTaskbar = false; WindowState = FormWindowState.Minimized; FormBorderStyle = FormBorderStyle.None;
            Opacity = 0; Width = 1; Height = 1; Show();
            Native.ShowWindow(Handle, 0);

            uint mods, vk;
            if (ParseKey(_key, out mods, out vk))
            {
                Native.RegisterHotKey(Handle, HOTKEY_ID, mods | Native.MOD_NOREPEAT, vk);
            }

            _wand = new MouseWand();
            _wand.OnSelection = pt =>
            {
                BeginInvokeSafe(() => CaptureInteractive(new Rectangle(pt.X, pt.Y, 1, 1)));
            };

            _tray = new NotifyIcon();
            _tray.Icon = MakeTrayIcon();
            _tray.Text = "DSH 截图（" + _key + "）";
            _tray.Visible = true;
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add("框选截图  (" + _key + ")", null, (s, e) => CaptureInteractive(Rectangle.Empty));
            menu.Items.Add("整屏截图", null, (s, e) => CaptureFull());
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("打开截图目录", null, (s, e) => Process.Start("explorer.exe", _dir));
            ToolStripMenuItem auto = new ToolStripMenuItem("开机自启");
            auto.Checked = IsAutostart();
            auto.Click += ToggleAutostart;
            menu.Items.Add(auto);            menu.Items.Add("退出", null, (s, e) => { _tray.Visible = false; Application.Exit(); });
            _tray.ContextMenuStrip = menu;
            _tray.DoubleClick += (s, e) => CaptureInteractive(Rectangle.Empty);
            _tray.DoubleClick += (s, e) => CaptureInteractive(Rectangle.Empty);
        }

        static string AutostartPath()
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                    return k == null ? null : k.GetValue("DSHShot") as string;
            }
            catch { return null; }
        }

        static bool IsAutostart() { return AutostartPath() != null; }

        void ToggleAutostart(object sender, EventArgs e)
        {
            ToolStripMenuItem item = sender as ToolStripMenuItem;
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    if (k == null) return;
                    if (IsAutostart())
                    {
                        k.DeleteValue("DSHShot", false);
                        if (item != null) item.Checked = false;
                    }
                    else
                    {
                        string exe = System.Reflection.Assembly.GetExecutingAssembly().Location;
                        k.SetValue("DSHShot", "\"" + exe + "\" --hotkey --notify");
                        if (item != null) item.Checked = true;
                    }
                }
            }
            catch (Exception ex) { if (_notify) Balloon("自启设置失败", ex.Message); }
        }

        void BeginInvokeSafe(Action a)
        {
            try
            {
                if (IsDisposed || !IsHandleCreated) return;
                BeginInvoke(a);
            }
            catch { }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Native.WM_HOTKEY && m.WParam.ToInt32() == HOTKEY_ID)
            {
                CaptureInteractive(Rectangle.Empty);
            }
            base.WndProc(ref m);
        }

        protected override void OnPaintBackground(PaintEventArgs e) { }

        void CaptureInteractive(Rectangle ignored)
        {
            if (_busy) return;
            _busy = true;
            try
            {
                Native.ShowWindow(Handle, 0);
                Thread.Sleep(120);
                string path = Path.Combine(_dir, "shot-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff") + ".png");
                int code = ProgramMode.Overlay(path);
                if (code == 0)
                {
                    LastShot.Write(path);
                    if (_notify) Balloon("已截图并复制", Path.GetFileName(path));
                    if (!string.IsNullOrEmpty(_onSaved)) TryRun(_onSaved, path);
                }
            }
            catch (Exception ex)
            {
                if (_notify) Balloon("截图失败", ex.Message);
            }
            finally { _busy = false; }
        }

        void CaptureFull()
        {
            try
            {
                Rectangle r = Grabber.VirtualBounds;
                using (Bitmap bmp = Grabber.Copy(r))
                {
                    string path = Path.Combine(_dir, "shot-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff") + ".png");
                    bmp.Save(path, ImageFormat.Png);
                    try { Clipboard.SetImage(bmp); } catch { }
                    LastShot.Write(path);
                    if (_notify) Balloon("整屏已复制", Path.GetFileName(path));
                    if (!string.IsNullOrEmpty(_onSaved)) TryRun(_onSaved, path);
                }
            }
            catch (Exception ex) { if (_notify) Balloon("截图失败", ex.Message); }
        }

        static void TryRun(string exe, string arg)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(exe, "\"" + arg + "\"");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
            }
            catch { }
        }

        void Balloon(string title, string body)
        {
            try
            {
                _tray.BalloonTipTitle = title;
                _tray.BalloonTipText = body;
                _tray.ShowBalloonTip(2200);
            }
            catch { }
        }

        static Icon MakeTrayIcon()
        {
            using (Bitmap b = new Bitmap(32, 32))
            using (Graphics g = Graphics.FromImage(b))
            {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                using (SolidBrush bg = new SolidBrush(Color.FromArgb(30, 144, 255)))
                    g.FillEllipse(bg, 1, 1, 30, 30);
                using (Pen p = new Pen(Color.White, 2.4f))
                {
                    g.DrawRectangle(p, 8, 9, 16, 12);
                    g.DrawLine(p, 10, 21, 22, 21);
                }
                using (SolidBrush b2 = new SolidBrush(Color.White))
                    g.FillEllipse(b2, 13, 13, 6, 4);
                IntPtr h = b.GetHicon();
                Icon ic = (Icon)Icon.FromHandle(h).Clone();
                Native.DestroyIcon(h);
                return ic;
            }
        }

        static bool ParseKey(string key, out uint mods, out uint vk)
        {
            mods = 0; vk = 0;
            string[] parts = key.Split('+');
            string last = "";
            foreach (string raw in parts)
            {
                string p = raw.Trim().ToLowerInvariant();
                if (p == "ctrl" || p == "control") mods |= Native.MOD_CONTROL;
                else if (p == "alt") mods |= Native.MOD_ALT;
                else if (p == "shift") mods |= Native.MOD_SHIFT;
                else if (p == "win") mods |= Native.MOD_WIN;
                else last = p;
            }
            if (last.Length == 0) return false;
            if (last.Length == 1)
            {
                char c = char.ToUpperInvariant(last[0]);
                vk = (uint)c;
                return true;
            }
            if (last.StartsWith("f") && last.Length <= 3)
            {
                int n;
                if (int.TryParse(last.Substring(1), out n) && n >= 1 && n <= 24) { vk = (uint)(0x70 + n - 1); return true; }
            }
            Keys k;
            if (Enum.TryParse<Keys>(last, true, out k)) { vk = (uint)k; return true; }
            return false;
        }
    }

    /// <summary>全局鼠标：按下左键后等待拖拽松开，把选区起点交给回调。</summary>
    internal sealed class MouseWand
    {
        Native.HookProc _proc;
        IntPtr _hook;
        bool _armed;
        Native.POINT _down;
        public Action<Point> OnSelection;

        public MouseWand()
        {
            _proc = Callback;
            _hook = Native.SetWindowsHookEx(Native.WH_MOUSE_LL, _proc, Native.GetModuleHandle(null), 0);
        }

        ~MouseWand() { if (_hook != IntPtr.Zero) Native.UnhookWindowsHookEx(_hook); }

        IntPtr Callback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                Native.MSLLHOOKSTRUCT info = (Native.MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(Native.MSLLHOOKSTRUCT));
                if (msg == Native.WM_LBUTTONDOWN) { _armed = true; _down = info.pt; }
                else if (msg == Native.WM_LBUTTONUP && _armed)
                {
                    _armed = false;
                    Point p = new Point(_down.X, _down.Y);
                    Action<Point> cb = OnSelection;
                    if (cb != null) cb(p);
                }
            }
            return Native.CallNextHookEx(_hook, nCode, wParam, lParam);
        }
    }

    /// <summary>最近一次截图路径（%LOCALAPPDATA%\dsh-shot\last.txt）。</summary>
    internal static class LastShot
    {
        public static string Dir
        {
            get
            {
                string d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "dsh-shot");
                if (!Directory.Exists(d)) Directory.CreateDirectory(d);
                return d;
            }
        }
        public static void Write(string path)
        {
            try { File.WriteAllText(Path.Combine(Dir, "last.txt"), path, new UTF8Encoding(false)); } catch { }
        }
        public static string Read()
        {
            try
            {
                string f = Path.Combine(Dir, "last.txt");
                if (!File.Exists(f)) return null;
                string s = File.ReadAllText(f).Trim();
                return s.Length > 0 ? s : null;
            }
            catch { return null; }
        }
    }

    internal static class ProgramMode
    {
        public static int Overlay(string outPath)
        {
            try
            {
                Rectangle v = Grabber.VirtualBounds;
                Bitmap full = Grabber.Copy(v);
                using (OverlayForm f = new OverlayForm(full))
                {
                    f._outPath = outPath;
                    f.ShowDialog();
                    if (f.Cancelled || f.ResultBitmap == null) return 2;
                    if (!string.IsNullOrEmpty(outPath))
                    {
                        string dir = Path.GetDirectoryName(outPath);
                        if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
                        f.ResultBitmap.Save(outPath, ImageFormat.Png);
                        try { Clipboard.SetImage(f.ResultBitmap); } catch { }
                    }
                    return 0;
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("SHOT_ERROR: " + ex.Message);
                return 4;
            }
        }
    }

    internal sealed class Options
    {
        public string Out, OutDir, Key, OnSaved;
        public string Mode = "region";
        public bool NoUi, Clip, Hotkey, Notify;

        public static Options Parse(string[] a)
        {
            Options o = new Options();
            for (int i = 0; i < a.Length; i++)
            {
                string k = a[i];
                string v = i + 1 < a.Length ? a[i + 1] : null;
                switch (k)
                {
                    case "--out": o.Out = v; i++; break;
                    case "--out-dir": o.OutDir = v; i++; break;
                    case "--shot": o.Mode = (v ?? "region").ToLowerInvariant(); i++; break;
                    case "--key": o.Key = v; i++; break;
                    case "--on-saved": o.OnSaved = v; i++; break;
                    case "--no-ui": o.NoUi = true; break;
                    case "--clip": o.Clip = true; break;
                    case "--hotkey": o.Hotkey = true; break;
                    case "--notify": o.Notify = true; break;
                }
            }
            return o;
        }
    }
}
