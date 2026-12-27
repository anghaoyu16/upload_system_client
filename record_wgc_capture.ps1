$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$cs = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

public static class WgcCtl {
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] struct CURSORINFO { public int cbSize; public int flags; public IntPtr hCursor; public POINT ptScreenPos; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO pci);
  [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr hdc, int x, int y, IntPtr hIcon, int w, int h, int step, IntPtr flicker, int flags);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);

  static readonly object qlock = new object();
  static readonly Queue<string> q = new Queue<string>();
  static bool started = false;
  public static volatile bool quitSeen = false;

  public static void StartReader() {
    if (started) return;
    started = true;
    Thread t = new Thread(delegate() {
      try {
        string line;
        while ((line = Console.In.ReadLine()) != null) {
          line = line.Trim();
          if (line.Length == 0) continue;
          if (line == "quit") { quitSeen = true; lock (qlock) { q.Enqueue("quit"); } return; }
          lock (qlock) { q.Enqueue(line); }
        }
      } catch (Exception) { }
      quitSeen = true;
    });
    t.IsBackground = true;
    t.Start();
  }
  public static string Take() {
    lock (qlock) { if (q.Count == 0) return null; return q.Dequeue(); }
  }

  static Stream outStream = null;
  static readonly object wlock = new object();
  public static void InitOut() { outStream = Console.OpenStandardOutput(); }
  public static void Emit(byte[] data, int w, int h) {
    if (outStream == null || data == null) return;
    int len = data.Length;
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
    lock (wlock) {
      outStream.Write(header, 0, 12);
      outStream.Write(data, 0, len);
      outStream.Flush();
    }
  }

  public static bool IsWindowAlive(long hwnd) { return IsWindow(new IntPtr(hwnd)); }
  public static bool IsWindowMin(long hwnd) { return IsIconic(new IntPtr(hwnd)); }
  public static int[] WindowRect(long hwnd) {
    RECT r;
    if (!GetWindowRect(new IntPtr(hwnd), out r)) return null;
    return new int[] { r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top };
  }
  public static void DrawCursor(Bitmap bmp, int ox, int oy) {
    try {
      CURSORINFO ci = new CURSORINFO();
      ci.cbSize = Marshal.SizeOf(typeof(CURSORINFO));
      if (!GetCursorInfo(ref ci)) return;
      if ((ci.flags & 1) == 0 || ci.hCursor == IntPtr.Zero) return;
      int x = ci.ptScreenPos.X - ox;
      int y = ci.ptScreenPos.Y - oy;
      if (x < 0 || y < 0 || x >= bmp.Width || y >= bmp.Height) return;
      using (Graphics g = Graphics.FromImage(bmp)) {
        IntPtr hdc = g.GetHdc();
        try { DrawIconEx(hdc, x, y, ci.hCursor, 0, 0, 0, IntPtr.Zero, 3); }
        finally { g.ReleaseHdc(hdc); }
      }
    } catch (Exception) { }
  }
}

public static class WgcNative {
  [DllImport("d3d11.dll")] static extern int D3D11CreateDevice(IntPtr adapter, int driverType, IntPtr software, uint flags, IntPtr featureLevels, uint featureLevelCount, uint sdkVersion, out IntPtr device, out uint featureLevel, out IntPtr context);
  [DllImport("d3d11.dll")] static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgiDevice, out IntPtr graphicsDevice);
  [DllImport("combase.dll", CharSet=CharSet.Unicode)] static extern int WindowsCreateString(string source, int len, out IntPtr hstring);
  [DllImport("combase.dll")] static extern int WindowsDeleteString(IntPtr hstring);
  [DllImport("combase.dll")] static extern int RoGetActivationFactory(IntPtr hstring, ref Guid iid, out IntPtr factory);
  [ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IGraphicsCaptureItemInterop {
    [PreserveSig] int CreateForWindow(IntPtr hwnd, ref Guid iid, out IntPtr item);
    [PreserveSig] int CreateForMonitor(IntPtr hmon, ref Guid iid, out IntPtr item);
  }
  static IntPtr keepDev = IntPtr.Zero;
  static IntPtr keepCtx = IntPtr.Zero;
  static IntPtr keepDeviceIface = IntPtr.Zero;

  public static object CreateDevice() {
    IntPtr dev, ctx;
    uint fl;
    int hr = D3D11CreateDevice(IntPtr.Zero, 1, IntPtr.Zero, 0x20, IntPtr.Zero, 0, 7, out dev, out fl, out ctx);
    if (hr < 0) hr = D3D11CreateDevice(IntPtr.Zero, 5, IntPtr.Zero, 0x20, IntPtr.Zero, 0, 7, out dev, out fl, out ctx);
    if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    keepDev = dev;
    keepCtx = ctx;
    Guid iidDxgi = new Guid("54ec77fa-1377-44e6-8c32-88fd5f44c84c");
    IntPtr dxgi;
    hr = Marshal.QueryInterface(dev, ref iidDxgi, out dxgi);
    if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    IntPtr insp;
    hr = CreateDirect3D11DeviceFromDXGIDevice(dxgi, out insp);
    Marshal.Release(dxgi);
    if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    keepDeviceIface = insp;
    return Marshal.GetObjectForIUnknown(insp);
  }

  public static object CreateItemForWindow(IntPtr hwnd) {
    string cls = "Windows.Graphics.Capture.GraphicsCaptureItem";
    IntPtr hs;
    int hr = WindowsCreateString(cls, cls.Length, out hs);
    if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    Guid iidInterop = new Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356");
    IntPtr fac;
    hr = RoGetActivationFactory(hs, ref iidInterop, out fac);
    WindowsDeleteString(hs);
    if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    IGraphicsCaptureItemInterop interop = (IGraphicsCaptureItemInterop)Marshal.GetObjectForIUnknown(fac);
    Marshal.Release(fac);
    Guid iidItem = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
    IntPtr itemPtr;
    hr = interop.CreateForWindow(hwnd, ref iidItem, out itemPtr);
    if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    object o = Marshal.GetObjectForIUnknown(itemPtr);
    Marshal.Release(itemPtr);
    return o;
  }

  public static object CreatePool(object devObj, int format, int buffers, int width, int height) {
    Type poolType = Type.GetType("Windows.Graphics.Capture.Direct3D11CaptureFramePool, Windows.Graphics.Capture, ContentType=WindowsRuntime");
    if (poolType == null) throw new Exception("pool type not found");
    Type fmtType = Type.GetType("Windows.Graphics.DirectX.DirectXPixelFormat, Windows.Graphics, ContentType=WindowsRuntime");
    Type sizeType = Type.GetType("Windows.Graphics.SizeInt32, Windows.Graphics, ContentType=WindowsRuntime");
    if (fmtType == null || sizeType == null) throw new Exception("fmt/size type not found");
    object fmt = Enum.ToObject(fmtType, format);
    object size = Activator.CreateInstance(sizeType);
    sizeType.GetField("Width").SetValue(size, width);
    sizeType.GetField("Height").SetValue(size, height);
    MethodInfo m = null;
    foreach (MethodInfo mi in poolType.GetMethods(BindingFlags.Public | BindingFlags.Static)) {
      if (mi.Name == "CreateFreeThreaded") { m = mi; break; }
    }
    if (m == null) throw new Exception("CreateFreeThreaded not found");
    try {
      return m.Invoke(null, new object[] { devObj, fmt, buffers, size });
    } catch (TargetInvocationException tie) {
      if (tie.InnerException != null) throw new Exception("inner: " + tie.InnerException.GetType().FullName + ":" + tie.InnerException.Message);
      throw;
    }
  }
}
'@
Add-Type -TypeDefinition $cs -ReferencedAssemblies 'System.dll','System.Drawing.dll'

[WgcCtl]::InitOut()
[WgcCtl]::StartReader()

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Await-Op($op, [Type]$resultType) {
  $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($op))
  $task.Wait()
  return $task.Result
}

$script:sbType = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType=WindowsRuntime]
$script:itemType = [Windows.Graphics.Capture.GraphicsCaptureItem, Windows.Graphics.Capture, ContentType=WindowsRuntime]
$script:cfm = $script:sbType.GetMethods() | Where-Object { $_.Name -eq 'CreateCopyFromSurfaceAsync' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
$script:fmt = [int][Windows.Graphics.DirectX.DirectXPixelFormat]::B8G8R8A8UIntNormalized
$script:jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
$script:ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$script:ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [int64]78)

$script:devObj = $null
$script:showCursor = $true
$script:running = $false
$script:hwnd = [IntPtr]::Zero
$script:session = $null
$script:pool = $null
$script:lastW = 0
$script:lastH = 0
$script:blackData = $null
$script:blackW = 0
$script:blackH = 0
$script:lastBlack = [DateTime]::MinValue

function Make-Jpeg($bmp) {
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, $script:jpegCodec, $script:ep)
  $data = $ms.ToArray()
  $ms.Dispose()
  return $data
}

function Stop-Cap {
  try { if ($script:session) { $script:session.Dispose() } } catch { }
  try { if ($script:pool) { $script:pool.Dispose() } } catch { }
  $script:session = $null
  $script:pool = $null
  $script:running = $false
}

function Emit-Black {
  if ($script:lastW -le 0 -or $script:lastH -le 0) { return }
  if ($null -eq $script:blackData -or $script:blackW -ne $script:lastW -or $script:blackH -ne $script:lastH) {
    $script:blackData = New-Object byte[] -ArgumentList ([int]($script:lastW * $script:lastH * 4))
    $script:blackW = $script:lastW
    $script:blackH = $script:lastH
  }
  [WgcCtl]::Emit($script:blackData, $script:lastW, $script:lastH)
}

function Start-Cap([IntPtr]$h) {
  Stop-Cap
  $script:hwnd = $h
  $script:lastW = 0
  $script:lastH = 0
  $script:blackData = $null
  if ($null -eq $script:devObj) { $script:devObj = [WgcNative]::CreateDevice() }
  $itemObj = [WgcNative]::CreateItemForWindow($h)
  $it = [Windows.Graphics.Capture.GraphicsCaptureItem]$itemObj
  $w = $it.Size.Width
  $hgt = $it.Size.Height
  if ($w -le 0 -or $hgt -le 0) { throw 'invalid window size' }
  $pl = [WgcNative]::CreatePool($script:devObj, $script:fmt, 2, $w, $hgt)
  $ss = $pl.CreateCaptureSession($it)
  try { $ss.IsCursorCaptureEnabled = $false } catch { }
  try { $ss.IsBorderRequired = $false } catch { }
  $ss.StartCapture()
  $script:pool = $pl
  $script:session = $ss
  $script:lastW = $w
  $script:lastH = $hgt
  $script:running = $true
}

# 单帧截图模式（供截图/缩略图复用）：环境变量 WGC_SNAP_HWND + WGC_SNAP_OUT 触发，
# 走同一套 WGC 采集链路，拿到首帧后直接保存 PNG 并退出（不走 stdout 二进制帧协议）
if ($env:WGC_SNAP_HWND) {
  $snapOk = $false
  try {
    $hval = [IntPtr]([int64]$env:WGC_SNAP_HWND)
    Start-Cap $hval
    $deadline = [DateTime]::UtcNow.AddMilliseconds(4500)
    $snapBytes = $null
    $snapW = 0
    $snapH = 0
    while ([DateTime]::UtcNow -lt $deadline) {
      $fr = $null
      $sb = $null
      try {
        $tmp = $script:pool.TryGetNextFrame()
        while ($null -ne $tmp) {
          if ($null -ne $fr) { $fr.Dispose() }
          $fr = $tmp
          $tmp = $script:pool.TryGetNextFrame()
        }
        if ($null -eq $fr) { Start-Sleep -Milliseconds 8; continue }
        $op2 = $script:cfm.Invoke($null, @($fr.Surface))
        $sb = Await-Op $op2 $script:sbType
        $snapW = $sb.PixelWidth
        $snapH = $sb.PixelHeight
        $snapBytes = New-Object byte[] -ArgumentList ([int]($snapW * $snapH * 4))
        $buf = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($snapBytes)
        $sb.CopyToBuffer($buf)
        $sb.Dispose()
        $fr.Dispose()
        break
      } catch {
        if ($null -ne $sb) { try { $sb.Dispose() } catch { } }
        if ($null -ne $fr) { try { $fr.Dispose() } catch { } }
        Start-Sleep -Milliseconds 20
      }
    }
    if ($null -eq $snapBytes -or $snapW -le 0 -or $snapH -le 0) { throw 'no frame' }
    $bmp = New-Object System.Drawing.Bitmap($snapW, $snapH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $rect = New-Object System.Drawing.Rectangle(0, 0, $snapW, $snapH)
    $bd = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, $bmp.PixelFormat)
    [System.Runtime.InteropServices.Marshal]::Copy($snapBytes, 0, $bd.Scan0, $snapBytes.Length)
    $bmp.UnlockBits($bd)
    $outPath = [string]$env:WGC_SNAP_OUT
    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    $snapOk = $true
  } catch { }
  try { Stop-Cap } catch { }
  if ($snapOk) { exit 0 } else { exit 2 }
}

while ($true) {
  if ([WgcCtl]::quitSeen) { break }
  $cmd = [WgcCtl]::Take()
  while ($null -ne $cmd) {
    $parts = $cmd.Split(' ')
    $op = $parts[0]
    if ($op -eq 'cursor') {
      $script:showCursor = ($parts.Length -gt 1 -and $parts[1] -eq '1')
    } elseif ($op -eq 'stop') {
      Stop-Cap
    } elseif ($op -eq 'start') {
      if ($parts.Length -gt 2 -and $parts[1] -eq 'window') {
        try {
          $hval = [IntPtr]([int64]$parts[2])
          Start-Cap $hval
        } catch {
          Stop-Cap
          exit 2
        }
      }
    }
    if ([WgcCtl]::quitSeen) { break }
    $cmd = [WgcCtl]::Take()
  }
  if ([WgcCtl]::quitSeen) { break }
  if (-not $script:running) {
    Start-Sleep -Milliseconds 15
    continue
  }
  $fr = $null
  $sb = $null
  $bmp = $null
  try {
    $hv = $script:hwnd.ToInt64()
    if (-not [WgcCtl]::IsWindowAlive($hv)) {
      Stop-Cap
      exit 3
    }
    if ([WgcCtl]::IsWindowMin($hv)) {
      $now = [DateTime]::UtcNow
      if (($now - $script:lastBlack).TotalMilliseconds -ge 400) {
        $script:lastBlack = $now
        Emit-Black
      }
      Start-Sleep -Milliseconds 20
      continue
    }
    $tmp = $script:pool.TryGetNextFrame()
    while ($null -ne $tmp) {
      if ($null -ne $fr) { $fr.Dispose() }
      $fr = $tmp
      $tmp = $script:pool.TryGetNextFrame()
    }
    if ($null -eq $fr) {
      Start-Sleep -Milliseconds 8
      continue
    }
    $op2 = $script:cfm.Invoke($null, @($fr.Surface))
    $sb = Await-Op $op2 $script:sbType
    $fw = $sb.PixelWidth
    $fh = $sb.PixelHeight
    $bytes = New-Object byte[] -ArgumentList ([int]($fw * $fh * 4))
    $buf = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($bytes)
    $sb.CopyToBuffer($buf)
    if ($script:showCursor) {
      $bmp = New-Object System.Drawing.Bitmap($fw, $fh, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
      $rect = New-Object System.Drawing.Rectangle(0, 0, $fw, $fh)
      $bd = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, $bmp.PixelFormat)
      [System.Runtime.InteropServices.Marshal]::Copy($bytes, 0, $bd.Scan0, $bytes.Length)
      $bmp.UnlockBits($bd)
      $wr = [WgcCtl]::WindowRect($hv)
      if ($null -ne $wr) { [WgcCtl]::DrawCursor($bmp, $wr[0], $wr[1]) }
      $bd2 = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, $bmp.PixelFormat)
      [System.Runtime.InteropServices.Marshal]::Copy($bd2.Scan0, $bytes, 0, $bytes.Length)
      $bmp.UnlockBits($bd2)
      $bmp.Dispose()
      $bmp = $null
    }
    $sb.Dispose()
    $sb = $null
    $fr.Dispose()
    $fr = $null
    $script:lastW = $fw
    $script:lastH = $fh
    [WgcCtl]::Emit($bytes, $fw, $fh)
  } catch {
    if ($null -ne $sb) { try { $sb.Dispose() } catch { } }
    if ($null -ne $fr) { try { $fr.Dispose() } catch { } }
    if ($null -ne $bmp) { try { $bmp.Dispose() } catch { } }
    Start-Sleep -Milliseconds 20
  }
}
Stop-Cap
