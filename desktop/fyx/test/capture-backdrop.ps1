param([string]$Out, [string]$Stop)
# A plain magenta window behind Fyx for the capture-protection test (test/passive-run.js, part "capture"): whatever a
# capture shows where Fyx's bar and button are is either Fyx (left in) or this magenta (left out). It covers most of the
# screen but not all of it, so Fyx does not take it for a full-screen app. It writes its handle once shown, and closes
# when the $Stop file appears, or after fifteen minutes whatever happens.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form = New-Object System.Windows.Forms.Form
$form.Text = 'Fyx capture test - backdrop'
$form.FormBorderStyle = 'None'
$form.StartPosition = 'Manual'
$form.BackColor = [System.Drawing.Color]::FromArgb(255, 0, 255)
# The whole width (the floating button sits at the right edge), but not the whole height: not a full-screen app.
$form.Left = $area.Left
$form.Top = $area.Top + [int]($area.Height * 0.04)
$form.Width = $area.Width
$form.Height = [int]($area.Height * 0.92)
$form.ShowInTaskbar = $true
$born = Get-Date
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 200
$timer.Add_Tick({
    [System.IO.File]::WriteAllText($Out, (@{ hwnd = [int64]$form.Handle } | ConvertTo-Json -Compress))
    if ((Test-Path $Stop) -or ((Get-Date) - $born).TotalSeconds -gt 900) {
        $timer.Stop()
        $form.Close()
    }
})
$timer.Start()
[System.Windows.Forms.Application]::Run($form)
