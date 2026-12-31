param()
$ErrorActionPreference = 'SilentlyContinue'
$code = @"
using System;
using System.Runtime.InteropServices;

public static class RaInput
{
    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)]
    struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public INPUTUNION U; }

    [DllImport("user32.dll", SetLastError = true)]
    static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    [DllImport("user32.dll")]
    static extern uint MapVirtualKey(uint uCode, uint uMapType);

    const uint INPUT_MOUSE = 0;
    const uint INPUT_KEYBOARD = 1;
    const uint KEYEVENTF_KEYUP = 0x0002;
    const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    const uint MOUSEEVENTF_MOVE = 0x0001;
    const uint MOUSEEVENTF_ABSOLUTE = 0x8000;
    const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    const uint MOUSEEVENTF_LEFTUP = 0x0004;
    const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    const uint MOUSEEVENTF_WHEEL = 0x0800;

    static INPUT NewMouse(uint flags, int dx, int dy, uint data)
    {
        INPUT inp = new INPUT();
        inp.type = INPUT_MOUSE;
        inp.U.mi.dx = dx; inp.U.mi.dy = dy;
        inp.U.mi.mouseData = data;
        inp.U.mi.dwFlags = flags;
        return inp;
    }
    static INPUT NewKey(ushort vk, bool down)
    {
        INPUT inp = new INPUT();
        inp.type = INPUT_KEYBOARD;
        inp.U.ki.wVk = vk;
        inp.U.ki.wScan = (ushort)MapVirtualKey(vk, 0);
        uint flags = down ? 0u : KEYEVENTF_KEYUP;
        if (vk == 0x21 || vk == 0x22 || vk == 0x23 || vk == 0x24 || vk == 0x25 || vk == 0x26 || vk == 0x27 || vk == 0x28 ||
            vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C || vk == 0xA3 || vk == 0xA5)
            flags |= KEYEVENTF_EXTENDEDKEY;
        inp.U.ki.dwFlags = flags;
        return inp;
    }
    static void Send(INPUT inp)
    {
        INPUT[] arr = new INPUT[1];
        arr[0] = inp;
        SendInput(1, arr, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void MouseMove(int nx, int ny)
    {
        int x = (int)Math.Round(Math.Max(0, Math.Min(65535, nx)) * 65535.0 / 65535.0);
        int y = (int)Math.Round(Math.Max(0, Math.Min(65535, ny)) * 65535.0 / 65535.0);
        Send(NewMouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE, x, y, 0));
    }
    public static void Button(int btn, bool down)
    {
        uint f;
        if (btn == 2) f = down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
        else if (btn == 1) f = down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
        else f = down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
        Send(NewMouse(f, 0, 0, 0));
    }
    public static void Wheel(int delta)
    {
        Send(NewMouse(MOUSEEVENTF_WHEEL, 0, 0, unchecked((uint)delta)));
    }
    public static void Key(int vk, bool down)
    {
        if (vk <= 0 || vk > 255) return;
        Send(NewKey((ushort)vk, down));
    }
}
"@
Add-Type -TypeDefinition $code -Language CSharp

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($line -eq $null) { break }
    $line = $line.Trim()
    if ($line -eq '' ) { continue }
    if ($line -eq 'quit') { break }
    $p = $line.Split(' ')
    try {
        switch ($p[0]) {
            'm' { if ($p.Length -ge 3) { [RaInput]::MouseMove([int]$p[1], [int]$p[2]) } }
            'b' { if ($p.Length -ge 3) { [RaInput]::Button([int]$p[1], $p[2] -eq '1') } }
            'w' { if ($p.Length -ge 2) { [RaInput]::Wheel([int]$p[1]) } }
            'k' { if ($p.Length -ge 3) { [RaInput]::Key([int]$p[1], $p[2] -eq '1') } }
        }
    } catch { }
}
