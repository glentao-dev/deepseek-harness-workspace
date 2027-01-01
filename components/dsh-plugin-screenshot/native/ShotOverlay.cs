// DSH ShotOverlay —— QQ 风格截图框选 + 标注（WinForms / GDI+，无第三方依赖）
// 用法（由 Shot.exe 调度，不需要手工调用）：
//   ShotOverlay.exe --out a.png [--shot full|window] [--hotkey] [--no-ui]
// 退出码：0 = 已出图；2 = 用户取消；3 = 无屏幕可截；4 = 保存失败。
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace DshShot
{
    internal static class Native
    {
        public const int VK_LBUTTON = 0x01;
        public const int VK_ESCAPE = 0x1B;
        public const int WH_MOUSE_LL = 14;
        public const int WM_LBUTTONDOWN = 0x0201;
        public const int WM_LBUTTONUP = 0x0202;
        public const int WM_RBUTTONDOWN = 0x0204;
        public const int WM_MOUSEMOVE = 0x0200;
        public const int SM_XVIRTUALSCREEN = 76, SM_YVIRTUALSCREEN = 77, SM_CXVIRTUALSCREEN = 78, SM_CYVIRTUALSCREEN = 79;

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT { public int X; public int Y; }

        [StructLayout(LayoutKind.Sequential)]
        public struct MSLLHOOKSTRUCT { public POINT pt; public uint mouseData; public uint flags; public uint time; public IntPtr dwExtraInfo; }

        public delegate IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] public static extern IntPtr GetWindowDC(IntPtr h);
        [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
        [DllImport("gdi32.dll")] public static extern bool BitBlt(IntPtr dest, int x, int y, int w, int h, IntPtr src, int sx, int sy, int rop);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
        [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr h);
        [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr SetWindowsHookEx(int id, HookProc fn, IntPtr mod, uint thread);
        [DllImport("user32.dll")] public static extern bool UnhookWindowsHookEx(IntPtr h);
        [DllImport("user32.dll")] public static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
        [DllImport("kernel32.dll")] public static extern IntPtr GetModuleHandle(string name);
        [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int Left, Top, Right, Bottom; }

        public const int SRCCOPY = 0x00CC0020;
        public const int SW_RESTORE = 9;
        public const uint MOD_CONTROL = 2, MOD_ALT = 1, MOD_SHIFT = 4, MOD_WIN = 8;
        public const uint MOD_NOREPEAT = 0x4000;
        public const int WM_HOTKEY = 0x0312;
        public const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4;
    }

    /// <summary>把一个屏幕矩形抓成 Bitmap（物理像素，DWM 缩放安全）。</summary>
    internal static class Grabber
    {
        public static Rectangle VirtualBounds
        {
            get
            {
                return new Rectangle(
                    Native.GetSystemMetrics(Native.SM_XVIRTUALSCREEN),
                    Native.GetSystemMetrics(Native.SM_YVIRTUALSCREEN),
                    Math.Max(1, Native.GetSystemMetrics(Native.SM_CXVIRTUALSCREEN)),
                    Math.Max(1, Native.GetSystemMetrics(Native.SM_CYVIRTUALSCREEN)));
            }
        }

        public static Bitmap Copy(Rectangle r)
        {
            if (r.Width <= 0 || r.Height <= 0) throw new ArgumentException("empty rect");
            Bitmap bmp = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                IntPtr dst = g.GetHdc();
                IntPtr dc = Native.GetWindowDC(IntPtr.Zero);
                try
                {
                    Native.BitBlt(dst, 0, 0, r.Width, r.Height, dc, r.Left, r.Top, Native.SRCCOPY);
                }
                finally
                {
                    Native.ReleaseDC(IntPtr.Zero, dc);
                    g.ReleaseHdc(dst);
                }
            }
            return bmp;
        }

        public static Bitmap ForegroundWindow()
        {
            IntPtr h = Native.GetForegroundWindow();
            Native.RECT rc;
            if (h == IntPtr.Zero || !Native.GetWindowRect(h, out rc)) return null;
            Rectangle r = Rectangle.FromLTRB(rc.Left, rc.Top, rc.Right, rc.Bottom);
            r.Intersect(VirtualBounds);
            if (r.Width < 8 || r.Height < 8) return null;
            return Copy(r);
        }
    }

    internal enum Tool { None = 0, Rect = 1, Ellipse = 2, Arrow = 3, Pen = 4, Highlighter = 5, Text = 6 }

    internal sealed class OverlayForm : Form
    {
        readonly Bitmap _full;          // 整屏冻结帧
        readonly Rectangle _virtual;    // 虚拟屏原点（物理像素）
        readonly float _scale;          // 逻辑像素 / 物理像素
        Bitmap _shot;                   // 冻结帧缩放版，_scale==1 时同理

        public Rectangle ResultRect;    // 物理屏幕坐标下选中的区域
        public Bitmap ResultBitmap;
        public bool Cancelled = true;

        // 选择框（逻辑坐标，相对 _virtual 原点）
        Point _start; bool _dragging; bool _selected;
        Rectangle _sel;

        Tool _tool = Tool.Rect;
        int _inkIndex = 2;
        readonly List<Shape> _shapes = new List<Shape>();
        Shape _temp;
        int _resizeHandle = -1;
        int _hoverHandle = -1;
        bool _movingSel;
        Rectangle _dragOriginSel;
        Point _dragOriginPt;
        readonly System.Windows.Forms.Timer _paintTimer = new System.Windows.Forms.Timer();
        bool _paintPending;

        // 工具条布局
        const int TB_H = 40, TB_PAD = 6, BTN = 28, GAP = 4, COLW = 30;
        Rectangle _tb; Rectangle _colorStrip;
        Rectangle[] _toolRects; Rectangle[] _colorRects;
        Rectangle _btnUndo, _btnCancel, _btnSave, _btnCopy;
        Rectangle _hintRect;

        public OverlayForm(Bitmap full)
        {
            _full = full;
            _virtual = Grabber.VirtualBounds;
            _scale = 1f;
            using (Graphics g = CreateGraphics()) _scale = g.DpiX / 96f;
            if (_scale <= 0.1f || _scale > 4f) _scale = 1f;

            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.Opaque, true);
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            TopMost = true;
            KeyPreview = true;
            Cursor = Cursors.Cross;
            Text = "DSH 截图";

            Rectangle b = _virtual;
            // 先把窗口放到整块虚拟屏上，再按逻辑尺寸换算
            Bounds = new Rectangle(b.X, b.Y, b.Width, b.Height);
            BuildLayout();
            _shot = Rescale(full, b.Size);
            _paintTimer.Interval = 15;
            _paintTimer.Tick += delegate { _paintTimer.Stop(); _paintPending = false; Invalidate(); Update(); };
        }

        // 拖动时最多约 60 帧/秒重绘：既避免 WM_PAINT 被连续鼠标消息饿死，也避免每个鼠标事件都整屏重画。
        void QueuePaint()
        {
            if (_paintPending) return;
            _paintPending = true;
            _paintTimer.Stop();
            _paintTimer.Start();
        }

        void PaintNow()
        {
            _paintPending = false;
            _paintTimer.Stop();
            Invalidate();
            Update();
        }

        Bitmap Rescale(Bitmap src, Size size)
        {
            if (src.Width == size.Width && src.Height == size.Height) return src;
            Bitmap b = new Bitmap(src.Width, src.Height, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(b))
            {
                g.Clear(Color.Black);
                g.DrawImage(src, new Rectangle(0, 0, src.Width, src.Height));
            }
            return b;
        }

        void BuildLayout()
        {
            Size cs = ClientSize;
            _toolRects = new Rectangle[7];
            _colorRects = new Rectangle[6];
            int nTools = 6, nColors = 5;
            int w = TB_PAD * 2 + nTools * BTN + (nTools - 1) * GAP + GAP * 2 + COLW + GAP * 2 + 2 * BTN + 2 * GAP + 2 * BTN + GAP * 2 + 8;
            _tb = new Rectangle(Math.Max(4, (cs.Width - w) / 2), 0, w, TB_H);
            int x = _tb.X + TB_PAD;
            for (int i = 0; i < nTools; i++) { _toolRects[i] = new Rectangle(x, _tb.Y + (TB_H - BTN) / 2, BTN, BTN); x += BTN + GAP; }
            x += GAP;
            _colorStrip = new Rectangle(x, _tb.Y + (TB_H - COLW) / 2, COLW, COLW);
            x += COLW + GAP;
            for (int i = 0; i < Math.Min(nColors, _colorRects.Length); i++)
            {
                int cx = _colorStrip.X + (i + 1) * (COLW + 2);
                if (cx + COLW > _tb.Right - 2) { cx = _toolRects[0].X; } // 兜底
                _colorRects[i] = new Rectangle(cx, _colorStrip.Y, 18, 18);
            }
            x = _tb.Right - TB_PAD - 2 * BTN - GAP - 2 * BTN - GAP - 2 * BTN - GAP - 2 * BTN - GAP;
            _btnUndo = new Rectangle(x, _toolRects[0].Y, BTN, BTN); x += BTN + GAP;
            _btnCancel = new Rectangle(x, _toolRects[0].Y, BTN, BTN); x += BTN + GAP;
            _btnCopy = new Rectangle(x, _toolRects[0].Y, 2 * BTN + GAP, BTN); x += 2 * BTN + GAP + GAP;
            _btnSave = new Rectangle(x, _toolRects[0].Y, 2 * BTN + GAP, BTN);
            _hintRect = Rectangle.Empty;
            // 颜色放在工具条下方第二行，避免与右侧按钮抢位置
            _colorStrip = new Rectangle(_tb.X + TB_PAD, _tb.Bottom + 6, nColors * (COLW + 6) + 10, COLW + 8);
            for (int i = 0; i < nColors; i++) _colorRects[i] = new Rectangle(_colorStrip.X + 6 + i * (COLW + 6), _colorStrip.Y + 6, COLW - 12 + 12, COLW - 12 + 12);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            Native.SetWindowPos(Handle, IntPtr.Zero, _virtual.X, _virtual.Y, _virtual.Width, _virtual.Height, Native.SWP_NOZORDER | 0);
        }

        // ---------------------------------------------------------------- 输入
        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Escape) { Cancelled = true; Close(); return; }
            if (e.Control && e.KeyCode == Keys.C) { if (_selected) { Cancelled = false; CopyAndClose(copy: true, save: false); } return; }
            if (e.Control && e.KeyCode == Keys.S) { if (_selected) { Cancelled = false; CopyAndClose(copy: true, save: true); } return; }
            if (e.KeyCode == Keys.Enter) { if (_selected) { Cancelled = false; CopyAndClose(copy: true, save: true); } return; }
            if (e.Control && e.KeyCode == Keys.Z) { if (_shapes.Count > 0) { _shapes.RemoveAt(_shapes.Count - 1); PaintNow(); } return; }
            if (e.KeyCode == Keys.A && e.Control) { _sel = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height); _selected = true; PlaceToolbar(); PaintNow(); return; }
            if (_tool == Tool.Text && e.KeyCode == Keys.Enter) return;
            base.OnKeyDown(e);
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            _paintTimer.Stop();
            _paintTimer.Dispose();
            base.OnFormClosed(e);
        }

        protected override bool IsInputKey(Keys k)
        {
            if (k == Keys.Escape || k == Keys.Enter) return true;
            return base.IsInputKey(k);
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Right) { Cancelled = true; Close(); return; }
            if (e.Button != MouseButtons.Left) return;
            Focus();
            if (!_selected)
            {
                if (_tb.Contains(e.Location)) { return; }
                _start = e.Location; _dragging = true; _selected = false; _resizeHandle = -1; _hoverHandle = -1; _movingSel = false;
                _sel = new Rectangle(e.Location, Size.Empty);
                PaintNow(); return;
            }
            Tool t = HitTool(e.Location);
            if (t != Tool.None)
            {
                if (t == _tool) { _tool = Tool.None; }
                else { _tool = t; }
                _temp = null; PaintNow(); return;
            }
            if (_btnUndo.Contains(e.Location)) { if (_shapes.Count > 0) _shapes.RemoveAt(_shapes.Count - 1); PaintNow(); return; }
            if (_btnCancel.Contains(e.Location)) { Cancelled = true; Close(); return; }
            if (_btnSave.Contains(e.Location)) { Cancelled = false; CopyAndClose(copy: true, save: true); return; }
            if (_btnCopy.Contains(e.Location)) { Cancelled = false; CopyAndClose(copy: true, save: false); return; }
            if (_colorStrip.Contains(e.Location))
            {
                for (int i = 0; i < _colorRects.Length; i++)
                    if (_colorRects[i].Contains(e.Location)) { _inkIndex = i; PaintNow(); return; }
                return;
            }
            // 控制点有一半在选区边界外，必须先做控制点命中测试，再判断“点在选择区外取消选择”。
            int handle = HitHandle(e.Location);
            if (handle >= 0)
            {
                _dragging = true; _resizeHandle = handle; _hoverHandle = handle; _movingSel = false;
                _dragOriginSel = _sel; _dragOriginPt = e.Location;
                Cursor = HandleCursor(handle);
                Capture = true;
                PaintNow();
                return;
            }
            if (!_sel.Contains(e.Location))
            {
                _dragging = false; _selected = false; _resizeHandle = -1; _hoverHandle = -1; _movingSel = false;
                _sel = Rectangle.Empty; Cursor = Cursors.Cross;
                PaintNow(); return;
            }
            if (_tool == Tool.None)
            {
                _dragging = true; _movingSel = true; _resizeHandle = -1; _hoverHandle = -1;
                _dragOriginSel = _sel; _dragOriginPt = e.Location;
                Cursor = Cursors.SizeAll; Capture = true; return;
            }
            if (_tool == Tool.Text)
            {
                using (InputBox box = new InputBox())
                {
                    if (box.ShowDialog(this) == DialogResult.OK && box.Value.Trim().Length > 0)
                    {
                        _shapes.Add(new Shape(Tool.Text, Ink(_inkIndex), e.Location, e.Location) { Text = box.Value.Trim(), FontHeight = 20 });
                        Invalidate();
                    }
                }
                return;
            }
            _temp = new Shape(_tool, Ink(_inkIndex), e.Location, e.Location);
            _dragging = true;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            if (_dragging && !_selected)
            {
                _sel = RectFromPoints(_start, e.Location);
                QueuePaint();
                return;
            }
            if (_dragging && _selected && _resizeHandle >= 0)
            {
                ResizeSelection(e.Location);
                // 拖动期间工具条保持原位，松手后再重新定位，避免按钮闪烁/消失。
                QueuePaint();
                return;
            }
            if (_dragging && _selected && _movingSel)
            {
                int mdx = e.X - _dragOriginPt.X, mdy = e.Y - _dragOriginPt.Y;
                int mnx = Math.Max(0, Math.Min(ClientSize.Width - _dragOriginSel.Width, _dragOriginSel.X + mdx));
                int mny = Math.Max(0, Math.Min(ClientSize.Height - _dragOriginSel.Height, _dragOriginSel.Y + mdy));
                _sel = new Rectangle(mnx, mny, _dragOriginSel.Width, _dragOriginSel.Height);
                QueuePaint();
                return;
            }
            if (_dragging && _temp != null)
            {
                _temp.End = e.Location;
                if (_temp.Tool == Tool.Pen || _temp.Tool == Tool.Highlighter) _temp.Points.Add(e.Location);
                QueuePaint();
                return;
            }
            ApplyHoverCursor(e.Location);
            base.OnMouseMove(e);
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            if (_resizeHandle >= 0 || _movingSel)
            {
                _dragging = false; _resizeHandle = -1; _movingSel = false; Capture = false;
                PlaceToolbar(); ApplyHoverCursor(e.Location); PaintNow(); return;
            }
            if (!_selected && _dragging)
            {
                _dragging = false;
                _sel = RectFromPoints(_start, e.Location);
                if (_sel.Width < 3 || _sel.Height < 3) { _sel = Rectangle.Empty; PaintNow(); return; }
                _selected = true;
                PlaceToolbar();
                ApplyHoverCursor(e.Location);
                PaintNow();
                return;
            }
            if (_dragging && _temp != null)
            {
                _temp.End = e.Location;
                if (_temp.IsBigEnough()) _shapes.Add(_temp);
                _temp = null; _dragging = false;
                PaintNow();
            }
        }

        void PlaceToolbar()
        {
            Size cs = ClientSize;
            int y = _sel.Bottom + 8;
            if (y + TB_H + 50 > cs.Height) y = Math.Max(4, _sel.Top - TB_H - 8);
            if (y < 4) y = 4;
            int x = Math.Max(4, Math.Min(_sel.Left, cs.Width - _tb.Width - 4));
            int oldTbX = _tb.X;
            MoveRect(ref _tb, x, y);
            int dx = _tb.X - oldTbX;
            MoveRect(ref _colorStrip, _tb.X + TB_PAD, _tb.Bottom + 6);
            for (int i = 0; i < _colorRects.Length; i++) _colorRects[i] = new Rectangle(_colorStrip.X + 6 + i * (COLW + 6), _colorStrip.Y + 6, COLW, COLW);
            for (int i = 0; i < _toolRects.Length; i++) MoveRect(ref _toolRects[i], _toolRects[i].X + dx, _tb.Y + (TB_H - BTN) / 2);
            ReflowButtons();
        }

        void ReflowButtons()
        {
            int y = _tb.Y + (TB_H - BTN) / 2;
            int x = _tb.Right - TB_PAD - (2 * BTN + GAP) - GAP - (2 * BTN + GAP) - GAP - BTN - GAP - BTN;
            MoveRect(ref _btnUndo, x, y); x += BTN + GAP;
            MoveRect(ref _btnCancel, x, y); x += BTN + GAP;
            MoveRect(ref _btnCopy, x, y); x += 2 * BTN + GAP + GAP;
            MoveRect(ref _btnSave, x, y);
        }

        static void MoveRect(ref Rectangle r, int x, int y) { r = new Rectangle(x, y, r.Width, r.Height); }

        Rectangle RectFromPoints(Point a, Point b)
        {
            int x = Math.Min(a.X, b.X), y = Math.Min(a.Y, b.Y);
            int w = Math.Abs(a.X - b.X), h = Math.Abs(a.Y - b.Y);
            return new Rectangle(x, y, w, h);
        }

        int HitHandle(Point p)
        {
            if (!_selected) return -1;
            int tol = 8;
            Point[] pts = HandlePoints(_sel);
            for (int i = 0; i < pts.Length; i++)
            {
                if (Math.Abs(p.X - pts[i].X) <= tol && Math.Abs(p.Y - pts[i].Y) <= tol) return i;
            }
            // 整条边框都可拖拽：角部优先走上方的控制点，边框中段按最近的一条边判定方向。
            Rectangle r = _sel;
            int edgeTol = 6;
            int best = int.MaxValue, handle = -1;
            int dTop = Math.Abs(p.Y - r.Top), dBottom = Math.Abs(p.Y - r.Bottom);
            int dLeft = Math.Abs(p.X - r.Left), dRight = Math.Abs(p.X - r.Right);
            if (p.X >= r.Left - edgeTol && p.X <= r.Right + edgeTol)
            {
                if (dTop <= edgeTol && dTop < best) { best = dTop; handle = 4; }
                if (dBottom <= edgeTol && dBottom < best) { best = dBottom; handle = 5; }
            }
            if (p.Y >= r.Top - edgeTol && p.Y <= r.Bottom + edgeTol)
            {
                if (dLeft <= edgeTol && dLeft < best) { best = dLeft; handle = 6; }
                if (dRight <= edgeTol && dRight < best) { best = dRight; handle = 7; }
            }
            return handle;
        }

        // 悬停/拖拽时统一设置鼠标指针：边框上显示对应方向的缩放工具，内部（无标注工具时）显示移动，其余为十字。
        void ApplyHoverCursor(Point p)
        {
            if (_selected)
            {
                int h = HitHandle(p);
                if (h >= 0) { Cursor = HandleCursor(h); SetHoverHandle(h); return; }
                Cursor = _sel.Contains(p) && _tool == Tool.None ? Cursors.SizeAll : Cursors.Cross;
                SetHoverHandle(-1);
                return;
            }
            Cursor = Cursors.Cross;
            SetHoverHandle(-1);
        }

        void SetHoverHandle(int h)
        {
            if (_hoverHandle == h) return;
            _hoverHandle = h;
            PaintNow();
        }

        // 高亮当前命中的边框段：让“这里可以拖动”在画面上也有可见标记，而不只依赖系统光标。
        static void DrawBorderHighlight(Graphics g, Rectangle r, int handle)
        {
            if (handle < 0) return;
            using (Pen p = new Pen(Color.FromArgb(255, 122, 200, 255), 3.4f))
            {
                p.StartCap = LineCap.Round; p.EndCap = LineCap.Round;
                bool top = handle == 0 || handle == 1 || handle == 4;
                bool bottom = handle == 2 || handle == 3 || handle == 5;
                bool left = handle == 0 || handle == 2 || handle == 6;
                bool right = handle == 1 || handle == 3 || handle == 7;
                if (top) g.DrawLine(p, r.Left, r.Top, r.Right, r.Top);
                if (bottom) g.DrawLine(p, r.Left, r.Bottom, r.Right, r.Bottom);
                if (left) g.DrawLine(p, r.Left, r.Top, r.Left, r.Bottom);
                if (right) g.DrawLine(p, r.Right, r.Top, r.Right, r.Bottom);
            }
        }

        static Point[] HandlePoints(Rectangle r)
        {
            return new Point[] {
                new Point(r.Left, r.Top), new Point(r.Right, r.Top),
                new Point(r.Left, r.Bottom), new Point(r.Right, r.Bottom),
                new Point(r.Left + r.Width / 2, r.Top), new Point(r.Left + r.Width / 2, r.Bottom),
                new Point(r.Left, r.Top + r.Height / 2), new Point(r.Right, r.Top + r.Height / 2)
            };
        }

        static Cursor HandleCursor(int handle)
        {
            switch (handle)
            {
                case 0: case 3: return Cursors.SizeNWSE;
                case 1: case 2: return Cursors.SizeNESW;
                case 4: case 5: return Cursors.SizeNS;
                default: return Cursors.SizeWE;
            }
        }

        void ResizeSelection(Point p)
        {
            Rectangle r = _dragOriginSel;
            int dx = p.X - _dragOriginPt.X, dy = p.Y - _dragOriginPt.Y;
            int l = r.Left, t = r.Top, rt = r.Right, b = r.Bottom;
            switch (_resizeHandle)
            {
                case 0: l += dx; t += dy; break;
                case 1: rt += dx; t += dy; break;
                case 2: l += dx; b += dy; break;
                case 3: rt += dx; b += dy; break;
                case 4: t += dy; break;
                case 5: b += dy; break;
                case 6: l += dx; break;
                case 7: rt += dx; break;
            }
            l = Math.Max(0, Math.Min(ClientSize.Width, l));
            rt = Math.Max(0, Math.Min(ClientSize.Width, rt));
            t = Math.Max(0, Math.Min(ClientSize.Height, t));
            b = Math.Max(0, Math.Min(ClientSize.Height, b));
            int minSize = 8;
            if (rt - l < minSize)
            {
                if (_resizeHandle == 0 || _resizeHandle == 2 || _resizeHandle == 6) l = Math.Max(0, rt - minSize);
                else rt = Math.Min(ClientSize.Width, l + minSize);
            }
            if (b - t < minSize)
            {
                if (_resizeHandle == 0 || _resizeHandle == 1 || _resizeHandle == 4) t = Math.Max(0, b - minSize);
                else b = Math.Min(ClientSize.Height, t + minSize);
            }
            _sel = new Rectangle(l, t, rt - l, b - t);
        }

        Tool HitTool(Point p)
        {
            Tool[] order = new Tool[] { Tool.Rect, Tool.Ellipse, Tool.Arrow, Tool.Pen, Tool.Highlighter, Tool.Text };
            for (int i = 0; i < _toolRects.Length && i < order.Length; i++)
                if (_toolRects[i].Contains(p)) return order[i];
            return Tool.None;
        }

        static Color[] Palette()
        {
            return new Color[] { Color.FromArgb(235, 45, 55), Color.FromArgb(255, 159, 0), Color.FromArgb(255, 232, 0), Color.FromArgb(30, 200, 90), Color.FromArgb(0, 160, 255), Color.White };
        }

        Color Ink(int i) { Color[] c = Palette(); return c[Math.Max(0, Math.Min(c.Length - 1, i))]; }
        int InkWidth() { return _tool == Tool.Highlighter ? 18 : (_tool == Tool.Pen ? 3 : 3); }

        // ---------------------------------------------------------------- 输出
        void CopyAndClose(bool copy, bool save)
        {
            Rectangle logical = _sel;
            Rectangle phys = new Rectangle(
                _virtual.X + logical.X, _virtual.Y + logical.Y,
                logical.Width, logical.Height);
            phys.Intersect(_virtual);
            if (phys.Width < 1 || phys.Height < 1) { Cancelled = true; Close(); return; }
            ResultRect = phys;
            ResultBitmap = Compose(phys, logical);
            if (copy) TryClipboard(ResultBitmap);
            if (save && !string.IsNullOrEmpty(_outPath)) TrySave(ResultBitmap, _outPath);
            Close();
        }

        public string _outPath;

        Bitmap Compose(Rectangle phys, Rectangle logical)
        {
            Bitmap result = new Bitmap(phys.Width, phys.Height, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(result))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                if (_shot != null)
                {
                    float sx = _shot.Width / (float)Math.Max(1, ClientSize.Width);
                    float sy = _shot.Height / (float)Math.Max(1, ClientSize.Height);
                    Rectangle src = new Rectangle(
                        (int)Math.Round(logical.X * sx), (int)Math.Round(logical.Y * sy),
                        Math.Max(1, (int)Math.Round(logical.Width * sx)), Math.Max(1, (int)Math.Round(logical.Height * sy)));
                    src.Intersect(new Rectangle(0, 0, _shot.Width, _shot.Height));
                    g.DrawImage(_shot, new Rectangle(0, 0, result.Width, result.Height), src, GraphicsUnit.Pixel);
                }
                float scale = result.Width / (float)Math.Max(1, logical.Width);
                GraphicsState st = g.Save();
                g.ScaleTransform(scale, scale);
                g.TranslateTransform(-logical.X, -logical.Y);
                foreach (Shape s in _shapes) DrawShape(g, s, 1f);
                if (_temp != null) DrawShape(g, _temp, 1f);
                g.Restore(st);
            }
            return result;
        }

        static void TryClipboard(Bitmap bmp)
        {
            for (int i = 0; i < 6; i++)
            {
                try { Clipboard.SetImage(bmp); return; }
                catch { System.Threading.Thread.Sleep(40); }
            }
        }

        static void TrySave(Bitmap bmp, string path)
        {
            try
            {
                string dir = Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
                bmp.Save(path, ImageFormat.Png);
            }
            catch (Exception ex) { File.WriteAllText(path + ".error.txt", ex.ToString()); }
        }

        // ---------------------------------------------------------------- 绘制
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            int cw = ClientSize.Width, ch = ClientSize.Height;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (_shot != null)
            {
                g.InterpolationMode = InterpolationMode.NearestNeighbor;
                g.PixelOffsetMode = PixelOffsetMode.Half;
                g.DrawImage(_shot, new Rectangle(0, 0, cw, ch));
            }

            Rectangle r = _sel;
            bool hasArea = r.Width > 0 && r.Height > 0;
            bool showSel = _selected || (_dragging && hasArea);
            using (SolidBrush mask = new SolidBrush(Color.FromArgb(150, 10, 14, 20)))
            {
                if (showSel && hasArea)
                {
                    int topH = Math.Max(0, Math.Min(ch, r.Top));
                    int bottomY = Math.Max(0, Math.Min(ch, r.Bottom));
                    int midTop = Math.Max(0, Math.Min(ch, r.Top));
                    int midH = Math.Max(0, bottomY - midTop);
                    Rectangle top = new Rectangle(0, 0, cw, topH);
                    Rectangle bottom = new Rectangle(0, bottomY, cw, Math.Max(0, ch - bottomY));
                    Rectangle left = new Rectangle(0, midTop, Math.Max(0, Math.Min(cw, r.Left)), midH);
                    Rectangle right = new Rectangle(Math.Max(0, Math.Min(cw, r.Right)), midTop, Math.Max(0, cw - r.Right), midH);
                    if (top.Height > 0) g.FillRectangle(mask, top);
                    if (bottom.Height > 0) g.FillRectangle(mask, bottom);
                    if (left.Width > 0 && left.Height > 0) g.FillRectangle(mask, left);
                    if (right.Width > 0 && right.Height > 0) g.FillRectangle(mask, right);
                }
                else g.FillRectangle(mask, ClientRectangle);
            }

            if (_shot == null) return;

            if (showSel && hasArea)
            {
                using (Pen p = new Pen(Color.FromArgb(0, 150, 255), 1.6f))
                {
                    p.DashStyle = DashStyle.Solid;
                    g.DrawRectangle(p, r.X, r.Y, r.Width, r.Height);
                }
                if (_selected)
                {
                    int activeBorder = _resizeHandle >= 0 ? _resizeHandle : _hoverHandle;
                    DrawBorderHighlight(g, r, activeBorder);
                    DrawHandles(g, r);
                }
                using (Font f = new Font("Microsoft YaHei UI", 9f))
                using (SolidBrush b = new SolidBrush(Color.White))
                {
                    string label = r.Width.ToString() + " × " + r.Height.ToString();
                    SizeF sz = g.MeasureString(label, f);
                    float lx = r.Left + 4, ly = r.Top - sz.Height - 6;
                    if (ly < 2) ly = r.Top + 4;
                    using (SolidBrush bg = new SolidBrush(Color.FromArgb(180, 0, 0, 0)))
                        g.FillRectangle(bg, lx - 3, ly - 1, sz.Width + 6, sz.Height + 2);
                    g.DrawString(label, f, b, lx, ly);
                }
                if (_selected)
                {
                    // 标注
                    foreach (Shape s in _shapes) DrawShape(g, s, 1f);
                    if (_temp != null) DrawShape(g, _temp, 1f);
                    DrawToolbar(g);
                }
            }
            else if (!_selected && !_dragging)
            {
                using (Font f = new Font("Microsoft YaHei UI", 10f))
                using (SolidBrush b = new SolidBrush(Color.FromArgb(220, 255, 255, 255)))
                {
                    string tip = "拖动鼠标框选区域      Esc / 右键取消      Ctrl+A 全屏";
                    SizeF sz = g.MeasureString(tip, f);
                    using (SolidBrush bg = new SolidBrush(Color.FromArgb(170, 0, 0, 0)))
                        g.FillRectangle(bg, (cw - sz.Width) / 2 - 14, 40, sz.Width + 28, sz.Height + 12);
                    g.DrawString(tip, f, b, (cw - sz.Width) / 2, 46);
                }
            }
        }

        void DrawHandles(Graphics g, Rectangle r)
        {
            using (SolidBrush b = new SolidBrush(Color.White))
            using (Pen p = new Pen(Color.FromArgb(0, 150, 255), 1.2f))
            {
                Point[] pts = new Point[] {
                    new Point(r.Left, r.Top), new Point(r.Right, r.Top),
                    new Point(r.Left, r.Bottom), new Point(r.Right, r.Bottom),
                    new Point(r.Left + r.Width / 2, r.Top), new Point(r.Left + r.Width / 2, r.Bottom),
                    new Point(r.Left, r.Top + r.Height / 2), new Point(r.Right, r.Top + r.Height / 2)
                };
                foreach (Point pt in pts)
                {
                    Rectangle hr = new Rectangle(pt.X - 3, pt.Y - 3, 7, 7);
                    g.FillRectangle(b, hr); g.DrawRectangle(p, hr);
                }
            }
        }

        void DrawToolbar(Graphics g)
        {
            using (GraphicsPath path = RoundRect(_tb, 8))
            using (SolidBrush bg = new SolidBrush(Color.FromArgb(240, 30, 34, 42)))
            using (Pen edge = new Pen(Color.FromArgb(90, 255, 255, 255)))
            {
                g.FillPath(bg, path); g.DrawPath(edge, path);
            }
            Tool[] order = new Tool[] { Tool.Rect, Tool.Ellipse, Tool.Arrow, Tool.Pen, Tool.Highlighter, Tool.Text };
            string[] glyph = new string[] { "□", "○", "↗", "✎", "▤", "T" };
            for (int i = 0; i < _toolRects.Length && i < order.Length; i++)
            {
                bool active = _tool == order[i];
                DrawBtn(g, _toolRects[i], glyph[i], active);
            }
            // 颜色
            using (GraphicsPath path = RoundRect(_colorStrip, 8))
            using (SolidBrush bg = new SolidBrush(Color.FromArgb(240, 30, 34, 42)))
            using (Pen edge = new Pen(Color.FromArgb(90, 255, 255, 255)))
            {
                g.FillPath(bg, path); g.DrawPath(edge, path);
            }
            Color[] pal = Palette();
            for (int i = 0; i < _colorRects.Length && i < pal.Length; i++)
            {
                using (SolidBrush b = new SolidBrush(pal[i])) g.FillEllipse(b, _colorRects[i]);
                if (i == _inkIndex)
                    using (Pen p = new Pen(Color.White, 1.9f)) g.DrawEllipse(p, _colorRects[i].X - 3, _colorRects[i].Y - 3, _colorRects[i].Width + 6, _colorRects[i].Height + 6);
            }
            DrawBtn(g, _btnUndo, "↶", false);
            DrawBtn(g, _btnCancel, "✕", false);
            DrawTextBtn(g, _btnCopy, "复制", false);
            DrawTextBtn(g, _btnSave, "保存", true);
        }

        void DrawBtn(Graphics g, Rectangle r, string glyph, bool active)
        {
            using (GraphicsPath path = RoundRect(r, 6))
            using (SolidBrush bg = new SolidBrush(active ? Color.FromArgb(255, 30, 144, 255) : Color.FromArgb(55, 255, 255, 255)))
                g.FillPath(bg, path);
            using (Font f = new Font("Segoe UI", 12f, FontStyle.Bold))
            using (SolidBrush b = new SolidBrush(Color.White))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = StringAlignment.Center; sf.LineAlignment = StringAlignment.Center;
                g.DrawString(glyph, f, b, r, sf);
            }
        }

        void DrawTextBtn(Graphics g, Rectangle r, string text, bool primary)
        {
            using (GraphicsPath path = RoundRect(r, 6))
            using (SolidBrush bg = new SolidBrush(primary ? Color.FromArgb(255, 30, 144, 255) : Color.FromArgb(70, 255, 255, 255)))
                g.FillPath(bg, path);
            using (Font f = new Font("Microsoft YaHei UI", 9f, FontStyle.Bold))
            using (SolidBrush b = new SolidBrush(Color.White))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = StringAlignment.Center; sf.LineAlignment = StringAlignment.Center;
                g.DrawString(text, f, b, r, sf);
            }
        }

        static GraphicsPath RoundRect(Rectangle r, int radius)
        {
            GraphicsPath p = new GraphicsPath();
            int d = radius * 2;
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        static void DrawShape(Graphics g, Shape s, float alpha)
        {
            int a = (int)(s.Color.A * alpha);
            Color c = Color.FromArgb(Math.Max(0, Math.Min(255, a)), s.Color.R, s.Color.G, s.Color.B);
            int x = Math.Min(s.Start.X, s.End.X), y = Math.Min(s.Start.Y, s.End.Y);
            int w = Math.Abs(s.Start.X - s.End.X), h = Math.Abs(s.Start.Y - s.End.Y);
            switch (s.Tool)
            {
                case Tool.Rect:
                    using (Pen p = new Pen(c, s.Width)) g.DrawRectangle(p, x, y, w, h);
                    break;
                case Tool.Ellipse:
                    using (Pen p = new Pen(c, s.Width)) g.DrawEllipse(p, x, y, w, h);
                    break;
                case Tool.Arrow:
                    DrawArrow(g, s, c);
                    break;
                case Tool.Pen:
                    if (s.Points.Count > 1)
                        using (Pen p = new Pen(c, s.Width)) { p.StartCap = LineCap.Round; p.EndCap = LineCap.Round; p.LineJoin = LineJoin.Round; g.DrawLines(p, s.Points.ToArray()); }
                    break;
                case Tool.Highlighter:
                    if (s.Points.Count > 1)
                        using (Pen p = new Pen(Color.FromArgb(Math.Min(90, (int)c.A), c.R, c.G, c.B), s.Width)) { p.StartCap = LineCap.Round; p.EndCap = LineCap.Round; p.LineJoin = LineJoin.Round; g.DrawLines(p, s.Points.ToArray()); }
                    break;
                case Tool.Text:
                    using (Font f = new Font("Microsoft YaHei UI", s.FontHeight, FontStyle.Bold))
                    using (SolidBrush b = new SolidBrush(c))
                    {
                        string[] lines = s.Text.Split('\n');
                        for (int i = 0; i < lines.Length; i++)
                            g.DrawString(lines[i], f, b, s.Start.X, s.Start.Y + i * f.Height);
                    }
                    break;
            }
        }

        static void DrawArrow(Graphics g, Shape s, Color c)
        {
            using (Pen p = new Pen(c, s.Width))
            {
                p.StartCap = LineCap.Round; p.EndCap = LineCap.Round;
                g.DrawLine(p, s.Start, s.End);
                double ang = Math.Atan2(s.End.Y - s.Start.Y, s.End.X - s.Start.X);
                double len = Math.Max(10, s.Width * 4.2);
                Point a = new Point(s.End.X - (int)(len * Math.Cos(ang - 0.42)), s.End.Y - (int)(len * Math.Sin(ang - 0.42)));
                Point b = new Point(s.End.X - (int)(len * Math.Cos(ang + 0.42)), s.End.Y - (int)(len * Math.Sin(ang + 0.42)));
                using (SolidBrush br = new SolidBrush(c)) g.FillPolygon(br, new Point[] { s.End, a, b });
            }
        }
    }

    internal sealed class Shape
    {
        public Tool Tool; public Color Color; public int Width; public Point Start, End;
        public List<Point> Points = new List<Point>();
        public string Text = ""; public int FontHeight = 20;
        public Shape(Tool t, Color c, Point s, Point e) { Tool = t; Color = c; Start = s; End = e; Points.Add(s); }
        public bool IsBigEnough()
        {
            if (Tool == Tool.Pen || Tool == Tool.Highlighter) return Points.Count > 1;
            return Math.Abs(Start.X - End.X) > 2 || Math.Abs(Start.Y - End.Y) > 2;
        }
    }

    internal sealed class InputBox : Form
    {
        readonly TextBox _tb = new TextBox();
        public string Value { get { return _tb.Text; } }
        public InputBox()
        {
            Text = "输入文字"; FormBorderStyle = FormBorderStyle.FixedToolWindow; StartPosition = FormStartPosition.CenterParent;
            ClientSize = new Size(340, 84); TopMost = true; ShowInTaskbar = false;
            _tb.SetBounds(12, 14, 316, 26); _tb.Font = new Font("Microsoft YaHei UI", 10f);
            Button ok = new Button(); ok.Text = "确定"; ok.SetBounds(190, 48, 66, 26); ok.DialogResult = DialogResult.OK;
            Button cancel = new Button(); cancel.Text = "取消"; cancel.SetBounds(262, 48, 66, 26); cancel.DialogResult = DialogResult.Cancel;
            Controls.Add(_tb); Controls.Add(ok); Controls.Add(cancel);
            AcceptButton = ok; CancelButton = cancel;
            Shown += delegate { _tb.Focus(); };
        }
    }
}
