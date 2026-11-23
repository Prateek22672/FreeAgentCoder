# Presses keys and clicks for the passive-typing acceptance test (test/passive-helper.js talks to it, one line each way).
# It is a process of its own, so the keys arrive the way a keyboard's do while Fyx's main thread is free to take them.
# Safety: once told "guard <hwnd>", it presses nothing unless that window is the one in front, and it clicks only where
# the window under the point is the one it was told (Fyx's bar); the mouse pointer is put back after each click.
#   guard <hwnd> | fg | front <hwnd> | tap <vk> [shift] [ctrl] | uni <hex> [<hex> ...] | click <x> <y> <root> [times] | quit
$code = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class FyxIn {
    [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)] public struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public UNION u; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
    [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint type);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);

    static INPUT Key(ushort vk, ushort scan, uint flags) { INPUT i = new INPUT(); i.type = 1; i.u.ki.wVk = vk; i.u.ki.wScan = scan; i.u.ki.dwFlags = flags; return i; }
    static bool Extended(int vk) { return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E; }
    static uint Send(INPUT[] list) { return SendInput((uint)list.Length, list, Marshal.SizeOf(typeof(INPUT))); }
    static ushort Scan(int vk) { return (ushort)MapVirtualKey((uint)vk, 0); }

    public static uint Tap(int vk, bool shift, bool ctrl) {
        List<INPUT> l = new List<INPUT>();
        if (ctrl) { l.Add(Key(0x11, Scan(0x11), 0)); }
        if (shift) { l.Add(Key(0x10, Scan(0x10), 0)); }
        uint f = Extended(vk) ? 1u : 0u;
        l.Add(Key((ushort)vk, Scan(vk), f));
        l.Add(Key((ushort)vk, Scan(vk), f | 2));
        if (shift) { l.Add(Key(0x10, Scan(0x10), 2)); }
        if (ctrl) { l.Add(Key(0x11, Scan(0x11), 2)); }
        return Send(l.ToArray());
    }

    public static uint Unicode(ushort unit) { return Send(new INPUT[] { Key(0, unit, 4), Key(0, unit, 4 | 2) }); }

    public static IntPtr RootAt(int x, int y) { POINT p; p.X = x; p.Y = y; return GetAncestor(WindowFromPoint(p), 2); }

    public static uint Click(int x, int y, int times) {
        POINT old;
        GetCursorPos(out old);
        SetCursorPos(x, y);
        List<INPUT> l = new List<INPUT>();
        for (int k = 0; k < times; k++) {
            INPUT d = new INPUT(); d.type = 0; d.u.mi.dwFlags = 2;
            INPUT u = new INPUT(); u.type = 0; u.u.mi.dwFlags = 4;
            l.Add(d);
            l.Add(u);
        }
        uint n = Send(l.ToArray());
        System.Threading.Thread.Sleep(150);
        SetCursorPos(old.X, old.Y);
        return n;
    }

    public static bool Front(IntPtr h) {
        IntPtr fg = GetForegroundWindow();
        uint other = GetWindowThreadProcessId(fg, IntPtr.Zero);
        uint me = GetCurrentThreadId();
        bool joined = other != 0 && other != me && AttachThreadInput(me, other, true);
        if (IsIconic(h)) { ShowWindow(h, 9); }
        BringWindowToTop(h);
        SetForegroundWindow(h);
        if (joined) { AttachThreadInput(me, other, false); }
        return GetForegroundWindow() == h;
    }
}
'@
Add-Type -TypeDefinition $code
[void][FyxIn]::SetProcessDPIAware()
$script:guard = [IntPtr]::Zero

function Test-Front {
    return ($script:guard -eq [IntPtr]::Zero) -or ([FyxIn]::GetForegroundWindow() -eq $script:guard)
}

[Console]::Out.WriteLine('ready')
[Console]::Out.Flush()
while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line -or $line -eq 'quit') {
        break
    }
    $p = $line.Trim().Split(' ')
    $r = 'err unknown'
    try {
        switch ($p[0]) {
            'guard' {
                $script:guard = [IntPtr][int64]$p[1]
                $r = 'ok'
            }
            'fg' {
                $r = 'ok ' + [int64][FyxIn]::GetForegroundWindow()
            }
            'front' {
                $ok = [FyxIn]::Front([IntPtr][int64]$p[1])
                $r = $(if ($ok) { 'ok' } else { 'failed' }) + ' ' + [int64][FyxIn]::GetForegroundWindow()
            }
            'tap' {
                if (-not (Test-Front)) {
                    $r = 'refused ' + [int64][FyxIn]::GetForegroundWindow()
                } else {
                    $n = [FyxIn]::Tap([int]$p[1], ($p -contains 'shift'), ($p -contains 'ctrl'))
                    $r = 'ok ' + $n
                }
            }
            'uni' {
                if (-not (Test-Front)) {
                    $r = 'refused ' + [int64][FyxIn]::GetForegroundWindow()
                } else {
                    foreach ($u in $p[1..($p.Length - 1)]) {
                        [void][FyxIn]::Unicode([Convert]::ToUInt16($u, 16))
                    }
                    $r = 'ok'
                }
            }
            'click' {
                $root = [FyxIn]::RootAt([int]$p[1], [int]$p[2])
                $times = $(if ($p.Length -gt 4) { [int]$p[4] } else { 1 })
                if (-not (Test-Front)) {
                    $r = 'refused ' + [int64][FyxIn]::GetForegroundWindow()
                } elseif ($root -ne [IntPtr][int64]$p[3]) {
                    $r = 'refused point ' + [int64]$root
                } else {
                    [void][FyxIn]::Click([int]$p[1], [int]$p[2], $times)
                    $r = 'ok'
                }
            }
        }
    } catch {
        $r = 'err ' + $_.Exception.Message
    }
    [Console]::Out.WriteLine($r)
    [Console]::Out.Flush()
}
