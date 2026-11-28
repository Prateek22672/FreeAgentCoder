param([string]$Out, [string]$Stop, [string]$ColorFile)
# A plain colour behind Fyx for the contrast test (test/passive-run.js, part "contrast"): the colour in $ColorFile
# (six hex digits), changed while it runs. It never takes the keyboard (shown without activation), covers the top of the
# screen where the island sits and most of the rest (the floating button at the edge), but not all of it, so Fyx does not
# take it for a full-screen app. It writes its handle once shown, and closes when $Stop appears, or after five minutes.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
public class QuietForm : Form {
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { CreateParams cp = base.CreateParams; cp.ExStyle |= 0x08000000; return cp; } }
    public void Raise() { SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); }
}
"@
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form = New-Object QuietForm
$form.Text = 'Fyx contrast test - backdrop'
$form.FormBorderStyle = 'None'
$form.StartPosition = 'Manual'
$form.BackColor = [System.Drawing.Color]::Black
$form.Left = $area.Left
$form.Top = $area.Top
$form.Width = $area.Width
$form.Height = [int]($area.Height * 0.9)
$form.ShowInTaskbar = $false
# Above every ordinary window (the first run sat behind VS Code, so Fyx read VS Code's dark colour each time). Fyx's
# button and island are kept out of screen reads, so what they read is this colour wherever it sits in the order.
$form.TopMost = $true
$born = Get-Date
$shown = ''
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 200
$timer.Add_Tick({
    $want = ''
    if (Test-Path $ColorFile) { $want = ([System.IO.File]::ReadAllText($ColorFile)).Trim() }
    if ($want -match '^[0-9A-Fa-f]{6}$' -and $want -ne $script:shown) {
        $form.BackColor = [System.Drawing.ColorTranslator]::FromHtml('#' + $want)
        $form.Raise()
        $script:shown = $want
    }
    [System.IO.File]::WriteAllText($Out, (@{ hwnd = [int64]$form.Handle; color = $script:shown } | ConvertTo-Json -Compress))
    if ((Test-Path $Stop) -or ((Get-Date) - $born).TotalSeconds -gt 300) {
        $timer.Stop()
        $form.Close()
    }
})
$timer.Start()
[System.Windows.Forms.Application]::Run($form)
