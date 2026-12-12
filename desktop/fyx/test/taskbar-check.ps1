# Lists every window of Fyx that Windows would give a taskbar button (the owner, 5 Dec: users saw "the agent" and "the
# island" as running apps). Fyx should only ever have its tray icon. It only reads window styles; it changes nothing.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File test\taskbar-check.ps1            # every Fyx / electron process
#   powershell -NoProfile -ExecutionPolicy Bypass -File test\taskbar-check.ps1 -ProcessId 1234
#   ... -Watch 60    # look again every second for 60 seconds (open the bar, the card, the island while it runs)
#
# A window gets a button when it is visible and either has WS_EX_APPWINDOW, or has no owner and no WS_EX_TOOLWINDOW.
# Exit code 0: none found. 1: at least one (each is printed).
param(
    [int[]]$ProcessId = @(),
    [string[]]$Name = @('Fyx', 'electron'),
    [int]$Watch = 0
)

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class FyxTaskbar {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc fn, IntPtr l);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtrW(IntPtr h, int index);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int value, int size);
    public const long WS_EX_TOOLWINDOW = 0x80, WS_EX_APPWINDOW = 0x40000;
    // Every visible window of these processes looked at, so a clean result can be told apart from "saw nothing".
    public static HashSet<long> Looked = new HashSet<long>();
    public static List<string> Find(HashSet<uint> pids) {
        var found = new List<string>();
        EnumWindows((h, l) => {
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (!pids.Contains(pid) || !IsWindowVisible(h)) return true;
            Looked.Add(h.ToInt64());
            long ex = GetWindowLongPtrW(h, -20).ToInt64();
            bool owned = GetWindow(h, 4) != IntPtr.Zero; // GW_OWNER
            bool button = (ex & WS_EX_APPWINDOW) != 0 || (!owned && (ex & WS_EX_TOOLWINDOW) == 0);
            if (!button) return true;
            int cloaked;
            DwmGetWindowAttribute(h, 14, out cloaked, 4);
            var title = new StringBuilder(256); GetWindowTextW(h, title, 256);
            var cls = new StringBuilder(256); GetClassNameW(h, cls, 256);
            found.Add(String.Format("pid {0}  hwnd 0x{1:X}  title '{2}'  class {3}  exstyle 0x{4:X}  owned {5}  cloaked {6}",
                pid, h.ToInt64(), title, cls, ex, owned, cloaked));
            return true;
        }, IntPtr.Zero);
        return found;
    }
}
'@

function Get-FyxPids {
    if ($ProcessId.Count) { return $ProcessId }
    return @(Get-Process -Name $Name -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
}

$seen = @{}
$rounds = [Math]::Max(1, $Watch)
for ($i = 0; $i -lt $rounds; $i++) {
    $pids = [System.Collections.Generic.HashSet[uint32]]::new()
    foreach ($p in Get-FyxPids) { [void]$pids.Add([uint32]$p) }
    if ($i -eq 0) { Write-Output "Checking $($pids.Count) process(es): $(@($pids) -join ', ')" }
    foreach ($line in [FyxTaskbar]::Find($pids)) {
        if (-not $seen.ContainsKey($line)) {
            $seen[$line] = $true
            Write-Output "TASKBAR BUTTON: $line"
        }
    }
    if ($Watch -gt 0) { Start-Sleep -Seconds 1 }
}
Write-Output "Visible windows looked at: $([FyxTaskbar]::Looked.Count)"
if ($seen.Count) {
    Write-Output "$($seen.Count) Fyx window(s) would show on the taskbar."
    exit 1
}
Write-Output 'No Fyx window would show on the taskbar.'
exit 0
