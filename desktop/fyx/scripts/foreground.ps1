# Prints the title of the window in front ("localhost:5173 - Google Chrome"), so a screen grab can say where it came from.
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class FyxForeground {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int max);
}
"@
$title = New-Object System.Text.StringBuilder 512
[void][FyxForeground]::GetWindowText([FyxForeground]::GetForegroundWindow(), $title, 512)
[Console]::Out.WriteLine($title.ToString())
