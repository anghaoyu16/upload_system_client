/*
 * 截图工具 - 主进程底层采集（仅 Windows）
 * 通过 PowerShell + C# (Add-Type) 调用 Win32 API：
 *  - listNativeWindows(): 枚举可见顶层窗口（物理像素坐标，z-order 从上到下）
 *  - captureWindowToFile(hwnd, outPath): PrintWindow 截取整个窗口（含被遮挡窗口）
 *  - captureScreenRectToFile(x, y, w, h, outPath): 抓取屏幕物理像素区域（支持负坐标/多屏）
 */
const { execFile } = require('child_process');

const CS_SRC = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Diagnostics;
public class SsNative {
    public struct RECT { public int Left, Top, Right, Bottom; }
    public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int idx);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);

    public static void EnableDpi() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); return; } catch (Exception) {}
        try { SetProcessDPIAware(); } catch (Exception) {}
    }
    static string Q(string s) {
        if (s == null) s = "";
        StringBuilder b = new StringBuilder();
        b.Append((char)34);
        for (int i = 0; i < s.Length; i++) {
            char c = s[i];
            if (c == (char)92) { b.Append((char)92); b.Append((char)92); }
            else if (c == (char)34) { b.Append((char)92); b.Append((char)34); }
            else if (c == (char)10) { b.Append((char)92); b.Append((char)110); }
            else if (c == (char)13) { b.Append((char)92); b.Append((char)114); }
            else if (c == (char)9) { b.Append((char)92); b.Append((char)116); }
            else if (c < 32) b.Append((char)32);
            else b.Append(c);
        }
        b.Append((char)34);
        return b.ToString();
    }
    public static string EnumJson() {
        EnableDpi();
        StringBuilder outb = new StringBuilder();
        outb.Append("[");
        bool first = true;
        EnumWindows(delegate(IntPtr h, IntPtr l) {
            if (!IsWindowVisible(h)) return true;
            if (IsIconic(h)) return true;
            int tlen = GetWindowTextLength(h);
            if (tlen <= 0) return true;
            int ex = GetWindowLong(h, -20);
            if ((ex & 128) != 0) return true;
            int cloaked = 0;
            try { DwmGetWindowAttribute(h, 14, out cloaked, 4); } catch (Exception) {}
            if (cloaked != 0) return true;
            RECT r;
            if (!GetWindowRect(h, out r)) return true;
            int w = r.Right - r.Left;
            int ht = r.Bottom - r.Top;
            if (w < 48 || ht < 32) return true;
            StringBuilder sb = new StringBuilder(512);
            GetWindowText(h, sb, 512);
            StringBuilder cb = new StringBuilder(256);
            GetClassName(h, cb, 256);
            string cls = cb.ToString();
            if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") return true;
            uint pid = 0;
            GetWindowThreadProcessId(h, out pid);
            string pname = "";
            try { pname = Process.GetProcessById((int)pid).ProcessName; } catch (Exception) {}
            if (pname == "TextInputHost") return true;
            if (!first) outb.Append(",");
            first = false;
            outb.Append("{");
            outb.Append(Q("hwnd")).Append(":").Append(h.ToInt64());
            outb.Append(",").Append(Q("pid")).Append(":").Append(pid);
            outb.Append(",").Append(Q("exe")).Append(":").Append(Q(pname));
            outb.Append(",").Append(Q("cls")).Append(":").Append(Q(cls));
            outb.Append(",").Append(Q("title")).Append(":").Append(Q(sb.ToString()));
            outb.Append(",").Append(Q("x")).Append(":").Append(r.Left);
            outb.Append(",").Append(Q("y")).Append(":").Append(r.Top);
            outb.Append(",").Append(Q("w")).Append(":").Append(w);
            outb.Append(",").Append(Q("h")).Append(":").Append(ht);
            outb.Append("}");
            return true;
        }, IntPtr.Zero);
        outb.Append("]");
        return outb.ToString();
    }
    public static int[] WinRect(long hwnd) {
        RECT r;
        GetWindowRect(new IntPtr(hwnd), out r);
        return new int[] { r.Left, r.Top, r.Right, r.Bottom };
    }
    public static bool PrintHwnd(long hwnd, IntPtr hdc, uint flags) {
        return PrintWindow(new IntPtr(hwnd), hdc, flags);
    }
}
`;

const PS_PRELUDE = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Add-Type -TypeDefinition @\'\n' + CS_SRC + '\n\'@;';

const PS_ENUM = PS_PRELUDE + ' Write-Output ([SsNative]::EnumJson());';

const PS_CAP_WIN = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; Add-Type -TypeDefinition @\'\n' + CS_SRC + '\n\'@; ' +
  '$ssArg = $env:SS_ARGS | ConvertFrom-Json; [SsNative]::EnableDpi(); $rc = [SsNative]::WinRect([int64]$ssArg.hwnd); ' +
  '$w = $rc[2] - $rc[0]; $ht = $rc[3] - $rc[1]; ' +
  'if ($w -le 0 -or $ht -le 0) { Write-Output \'{"ok":false,"error":"invalid window size"}\'; exit 0 } ' +
  '$bmp = New-Object System.Drawing.Bitmap($w, $ht, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb); ' +
  '$g = [System.Drawing.Graphics]::FromImage($bmp); $hdc = $g.GetHdc(); $ok = $false; ' +
  'try { $ok = [SsNative]::PrintHwnd([int64]$ssArg.hwnd, $hdc, 2); } catch {} ' +
  '$g.ReleaseHdc($hdc); $g.Dispose(); ' +
  'if (-not $ok) { $g2 = [System.Drawing.Graphics]::FromImage($bmp); $hdc2 = $g2.GetHdc(); try { [SsNative]::PrintHwnd([int64]$ssArg.hwnd, $hdc2, 0) | Out-Null; } catch {} $g2.ReleaseHdc($hdc2); $g2.Dispose(); } ' +
  '$bmp.Save([string]$ssArg.out, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); ' +
  'Write-Output (\'{"ok":true,"width":\' + $w + \',"height":\' + $ht + \'}\');';

const PS_CAP_RECT = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; Add-Type -TypeDefinition @\'\n' + CS_SRC + '\n\'@; ' +
  '$ssArg = $env:SS_ARGS | ConvertFrom-Json; [SsNative]::EnableDpi(); ' +
  '$x = [int]$ssArg.x; $y = [int]$ssArg.y; $w = [int]$ssArg.w; $ht = [int]$ssArg.h; ' +
  'if ($w -le 0 -or $ht -le 0) { Write-Output \'{"ok":false,"error":"invalid rect"}\'; exit 0 } ' +
  '$bmp = New-Object System.Drawing.Bitmap($w, $ht); $g = [System.Drawing.Graphics]::FromImage($bmp); ' +
  '$g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size($w, $ht)), [System.Drawing.CopyPixelOperation]::SourceCopy); ' +
  '$g.Dispose(); $bmp.Save([string]$ssArg.out, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); ' +
  'Write-Output (\'{"ok":true,"width":\' + $w + \',"height":\' + $ht + \'}\');';

const PS_CAP_VS = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; Add-Type -AssemblyName System.Windows.Forms; Add-Type -TypeDefinition @\'\n' + CS_SRC + '\n\'@; ' +
  '$ssArg = $env:SS_ARGS | ConvertFrom-Json; [SsNative]::EnableDpi(); $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen; ' +
  'if ($vs.Width -le 0 -or $vs.Height -le 0) { Write-Output \'{"ok":false,"error":"no screen"}\'; exit 0 } ' +
  '$bmp = New-Object System.Drawing.Bitmap($vs.Width, $vs.Height); $g = [System.Drawing.Graphics]::FromImage($bmp); ' +
  '$g.CopyFromScreen($vs.Left, $vs.Top, 0, 0, (New-Object System.Drawing.Size($vs.Width, $vs.Height)), [System.Drawing.CopyPixelOperation]::SourceCopy); ' +
  '$g.Dispose(); $bmp.Save([string]$ssArg.out, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); ' +
  'Write-Output (\'{"ok":true,"x":\' + $vs.Left + \',"y":\' + $vs.Top + \',"width":\' + $vs.Width + \',"height":\' + $vs.Height + \'}\');';

function runPs(script, args) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({ ok: false, error: '仅支持 Windows' });
    const env = Object.assign({}, process.env, { SS_ARGS: JSON.stringify(args || {}) });
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      windowsHide: true,
      timeout: 25000,
      maxBuffer: 16 * 1024 * 1024,
      env: env
    }, (err, stdout, stderr) => {
      const out = String(stdout || '').trim();
      const errTxt = String(stderr || '').trim();
      if (err) {
        return resolve({ ok: false, error: errTxt || (err && err.message) || 'PowerShell 调用失败', stdout: out });
      }
      resolve({ ok: true, stdout: out, stderr: errTxt });
    });
  });
}

function parseJsonLine(text) {
  const lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const s = lines[i];
    if ((s[0] === '{' || s[0] === '[') && (s[s.length - 1] === '}' || s[s.length - 1] === ']')) {
      try { return JSON.parse(s); } catch (e) {}
    }
  }
  return null;
}

async function listNativeWindows() {
  const r = await runPs(PS_ENUM, {});
  if (!r.ok) return { ok: false, error: r.error, windows: [] };
  const arr = parseJsonLine(r.stdout);
  if (!Array.isArray(arr)) return { ok: false, error: r.stderr || '无法解析窗口列表', windows: [] };
  return { ok: true, windows: arr };
}

async function captureWindowToFile(hwnd, outPath) {
  const r = await runPs(PS_CAP_WIN, { hwnd: String(hwnd), out: String(outPath) });
  if (!r.ok) return { ok: false, error: r.error };
  const j = parseJsonLine(r.stdout);
  if (!j || !j.ok) return { ok: false, error: (j && j.error) || r.stderr || 'PrintWindow 失败' };
  return { ok: true, width: j.width, height: j.height };
}

async function captureScreenRectToFile(x, y, w, h, outPath) {
  const r = await runPs(PS_CAP_RECT, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), out: String(outPath) });
  if (!r.ok) return { ok: false, error: r.error };
  const j = parseJsonLine(r.stdout);
  if (!j || !j.ok) return { ok: false, error: (j && j.error) || r.stderr || '抓屏失败' };
  return { ok: true, width: j.width, height: j.height };
}

async function captureVirtualScreenToFile(outPath) {
  const r = await runPs(PS_CAP_VS, { out: String(outPath) });
  if (!r.ok) return { ok: false, error: r.error };
  const j = parseJsonLine(r.stdout);
  if (!j || !j.ok) return { ok: false, error: (j && j.error) || r.stderr || '抓屏失败' };
  return { ok: true, x: j.x, y: j.y, width: j.width, height: j.height };
}

module.exports = {
  listNativeWindows,
  captureWindowToFile,
  captureScreenRectToFile,
  captureVirtualScreenToFile
};
