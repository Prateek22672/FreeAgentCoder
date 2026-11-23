param([string]$Title, [string]$Out, [string]$Stop, [int]$Left = 80, [int]$Top = 80)
# A stand-in app for the passive-typing acceptance test (scripts/passive-test.js): a window with a text box. It writes,
# every 150 ms, its handle, the text that reached its box and every key the window was sent (KeyPreview), so the test
# can see that keys Fyx takes never reach the app and keys Fyx lets through do. It closes when the $Stop file appears,
# or after fifteen minutes whatever happens.
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object System.Windows.Forms.Form
$form.Text = $Title
$form.StartPosition = 'Manual'
$form.Left = $Left
$form.Top = $Top
$form.Width = 520
$form.Height = 200
$form.KeyPreview = $true
$box = New-Object System.Windows.Forms.TextBox
$box.Multiline = $true
$box.Dock = 'Fill'
$form.Controls.Add($box)
$keys = New-Object System.Collections.Generic.List[int]
$form.Add_KeyDown({ param($s, $e) $keys.Add([int]$e.KeyValue) })
# What a focus/blur test page shows: the window activated or deactivated, its box gaining or losing the keyboard, with
# the time in milliseconds.
$events = New-Object System.Collections.Generic.List[string]
$now = { [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }
$form.Add_Activated({ $events.Add('FOCUS ' + (& $now)) })
$form.Add_Deactivate({ $events.Add('BLUR ' + (& $now)) })
$box.Add_GotFocus({ $events.Add('box-focus ' + (& $now)) })
$box.Add_LostFocus({ $events.Add('box-blur ' + (& $now)) })
$born = Get-Date
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 150
$timer.Add_Tick({
    $state = @{ hwnd = [int64]$form.Handle; text = $box.Text; keys = @($keys.ToArray()); events = @($events.ToArray()) }
    [System.IO.File]::WriteAllText($Out, ($state | ConvertTo-Json -Compress))
    if ((Test-Path $Stop) -or ((Get-Date) - $born).TotalSeconds -gt 900) {
        $timer.Stop()
        $form.Close()
    }
})
$timer.Start()
[System.Windows.Forms.Application]::Run($form)
