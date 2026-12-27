$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$src = @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

public static class RecNative
{
    [StructLayout(LayoutKind.Sequential)]
    struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    struct POINT { public int X; public int Y; }
    [StructLayout(LayoutKind.Sequential)]
    struct CURSORINFO { public int cbSize; public int flags; public IntPtr hCursor; public POINT ptScreenPos; }

    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hWnd);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
    [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr hdcDest, int x, int y, int w, int h, IntPtr hdcSrc, int x1, int y1, uint rop);
    [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO pci);
    [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr hdc, int x, int y, IntPtr hIcon, int w, int h, int step, IntPtr flicker, int flags);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    static volatile bool running = false;
    static Thread worker = null;
    static int generation = 0;
    static int capMode = 1;
    static long capHwnd = 0;
    static int capX = 0;
    static int capY = 0;
    static int capW = 1280;
    static int capH = 720;
    static bool capBlt = false;
    static volatile bool showCursor = true;
    static int lastW = 0;
    static int lastH = 0;
    static Stream outStream = null;
    static ImageCodecInfo jpegCodec = null;
    static EncoderParameters jpegParams = null;
    static readonly object writeLock = new object();

    public static void Main()
    {
        InitDpi();
        outStream = Console.OpenStandardOutput();
        try
        {
            foreach (ImageCodecInfo c in ImageCodecInfo.GetImageEncoders())
            {
                if (c.MimeType == "image/jpeg") { jpegCodec = c; break; }
            }
            jpegParams = new EncoderParameters(1);
            jpegParams.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 78L);
        }
        catch (Exception) { }

        string line;
        while ((line = Console.In.ReadLine()) != null)
        {
            line = line.Trim();
            if (line.Length == 0) continue;
            string[] p = line.Split(' ');
            string cmd = p[0].ToLowerInvariant();
            if (cmd == "quit") break;
            if (cmd == "stop") { StopCapture(); continue; }
            if (cmd == "cursor") { showCursor = p.Length > 1 && p[1] == "1"; continue; }
            if (cmd == "start")
            {
                StopCapture();
                capBlt = false;
                if (p.Length > 1 && p[1] == "window")
                {
                    capMode = 1;
                    try { capHwnd = long.Parse(p[2]); } catch (Exception) { capHwnd = 0; }
                    capBlt = p.Length > 3 && p[3] == "blt";
                }
                else
                {
                    capMode = 2;
                    try { capX = int.Parse(p[2]); capY = int.Parse(p[3]); capW = int.Parse(p[4]); capH = int.Parse(p[5]); } catch (Exception) { }
                    capBlt = false;
                }
                lastW = 0;
                lastH = 0;
                running = true;
                int g = ++generation;
                Thread t = new Thread(delegate() { Loop(g); });
                t.IsBackground = true;
                t.Start();
                worker = t;
            }
        }
        running = false;
        generation++;
        try { if (worker != null) worker.Join(800); } catch (Exception) { }
    }

    static void InitDpi()
    {
        try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return; } catch (Exception) { }
        try { SetProcessDPIAware(); } catch (Exception) { }
    }

    static void StopCapture()
    {
        running = false;
        generation++;
        try { if (worker != null) worker.Join(900); } catch (Exception) { }
        worker = null;
    }

    static void Loop(int g)
    {
        while (running && g == generation)
        {
            int t0 = Environment.TickCount;
            try { CaptureOnce(g); } catch (Exception) { }
            int dt = Environment.TickCount - t0;
            int wait = 33 - dt;
            if (wait > 0) { try { Thread.Sleep(wait); } catch (Exception) { } }
        }
    }

    static Bitmap MakeBlack(int w, int h)
    {
        if (w <= 0) w = 1280;
        if (h <= 0) h = 720;
        if (w > 16384) w = 16384;
        if (h > 16384) h = 16384;
        return new Bitmap(w, h, PixelFormat.Format32bppArgb);
    }

    static void CaptureOnce(int g)
    {
        Bitmap bmp = null;
        int originX = 0;
        int originY = 0;
        bool ok = false;
        if (capMode == 1)
        {
            IntPtr h = new IntPtr(capHwnd);
            if (capHwnd != 0 && IsWindow(h) && !IsIconic(h))
            {
                RECT r;
                if (GetWindowRect(h, out r))
                {
                    int w = r.Right - r.Left;
                    int ht = r.Bottom - r.Top;
                    if (w > 0 && ht > 0 && w <= 16384 && ht <= 16384)
                    {
                        bmp = new Bitmap(w, ht, PixelFormat.Format32bppArgb);
                        originX = r.Left;
                        originY = r.Top;
                        using (Graphics gr = Graphics.FromImage(bmp))
                        {
                            IntPtr hdc = gr.GetHdc();
                            try
                            {
                                if (capBlt)
                                {
                                    IntPtr src = GetDC(IntPtr.Zero);
                                    try { BitBlt(hdc, 0, 0, w, ht, src, r.Left, r.Top, 0x00CC0020); ok = true; }
                                    finally { ReleaseDC(IntPtr.Zero, src); }
                                }
                                else
                                {
                                    bool p1 = PrintWindow(h, hdc, 2);
                                    if (!p1) PrintWindow(h, hdc, 0);
                                    ok = true;
                                }
                            }
                            finally { gr.ReleaseHdc(hdc); }
                        }
                    }
                }
            }
        }
        else
        {
            int w = capW;
            int ht = capH;
            if (w > 0 && ht > 0 && w <= 16384 && ht <= 16384)
            {
                bmp = new Bitmap(w, ht, PixelFormat.Format32bppArgb);
                originX = capX;
                originY = capY;
                using (Graphics gr = Graphics.FromImage(bmp))
                {
                    IntPtr hdc = gr.GetHdc();
                    try
                    {
                        IntPtr src = GetDC(IntPtr.Zero);
                        try { BitBlt(hdc, 0, 0, w, ht, src, capX, capY, 0x00CC0020); ok = true; }
                        finally { ReleaseDC(IntPtr.Zero, src); }
                    }
                    finally { gr.ReleaseHdc(hdc); }
                }
            }
        }
        if (g != generation)
        {
            if (bmp != null) { try { bmp.Dispose(); } catch (Exception) { } }
            return;
        }
        if (bmp == null)
        {
            bmp = MakeBlack(lastW, lastH);
        }
        else
        {
            lastW = bmp.Width;
            lastH = bmp.Height;
        }
        if (ok && showCursor) DrawCursor(bmp, originX, originY);
        if (g != generation)
        {
            try { bmp.Dispose(); } catch (Exception) { }
            return;
        }
        Emit(bmp);
        try { bmp.Dispose(); } catch (Exception) { }
    }

    static void DrawCursor(Bitmap bmp, int originX, int originY)
    {
        try
        {
            CURSORINFO ci = new CURSORINFO();
            ci.cbSize = Marshal.SizeOf(typeof(CURSORINFO));
            if (!GetCursorInfo(ref ci)) return;
            if ((ci.flags & 1) == 0 || ci.hCursor == IntPtr.Zero) return;
            int x = ci.ptScreenPos.X - originX;
            int y = ci.ptScreenPos.Y - originY;
            if (x < 0 || y < 0 || x >= bmp.Width || y >= bmp.Height) return;
            using (Graphics gr = Graphics.FromImage(bmp))
            {
                IntPtr hdc = gr.GetHdc();
                try { DrawIconEx(hdc, x, y, ci.hCursor, 0, 0, 0, IntPtr.Zero, 3); }
                finally { gr.ReleaseHdc(hdc); }
            }
        }
        catch (Exception) { }
    }

    static void Emit(Bitmap bmp)
    {
        try
        {
            int w = bmp.Width;
            int h = bmp.Height;
            int len = w * h * 4;
            byte[] data = new byte[len];
            Rectangle rect = new Rectangle(0, 0, w, h);
            BitmapData bd = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                int stride = bd.Stride;
                if (stride == w * 4)
                {
                    Marshal.Copy(bd.Scan0, data, 0, len);
                }
                else
                {
                    for (int y = 0; y < h; y++)
                    {
                        Marshal.Copy(new IntPtr(bd.Scan0.ToInt64() + (long)y * stride), data, y * w * 4, w * 4);
                    }
                }
            }
            finally { bmp.UnlockBits(bd); }
            byte[] header = new byte[12];
            header[0] = (byte)(w & 255);
            header[1] = (byte)((w >> 8) & 255);
            header[2] = (byte)((w >> 16) & 255);
            header[3] = (byte)((w >> 24) & 255);
            header[4] = (byte)(h & 255);
            header[5] = (byte)((h >> 8) & 255);
            header[6] = (byte)((h >> 16) & 255);
            header[7] = (byte)((h >> 24) & 255);
            header[8] = (byte)(len & 255);
            header[9] = (byte)((len >> 8) & 255);
            header[10] = (byte)((len >> 16) & 255);
            header[11] = (byte)((len >> 24) & 255);
            lock (writeLock)
            {
                outStream.Write(header, 0, 12);
                outStream.Write(data, 0, data.Length);
                outStream.Flush();
            }
        }
        catch (Exception) { }
    }
}
'@
Add-Type -TypeDefinition $src -ReferencedAssemblies 'System.dll','System.Drawing.dll'
[RecNative]::Main()
