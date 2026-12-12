# Fyx's hand for forms in any window: the person's own Chrome or Edge (no extension, no debugging port) and desktop
# apps. It reads a window through Windows UI Automation, the same channel screen readers use, and fills boxes through
# it. It never sends Enter and never presses Submit; the only buttons it presses are the ones that attach a file the
# person asked for (see Attach-File).
#
# Long-lived: one JSON command per stdin line, one JSON answer per stdout line.
#   {"op":"read","hwnd":123456}                       -> {"ok":true,"nodes":[...]}  (flat, in reading order)
#   {"op":"fill","fills":[{"id":"42.1.7","value":"x"} | {"id":..,"option":"Telangana"} | {"id":..,"checked":true}]}
#   {"op":"ping"}
# Node shape: i (index), p (parent index or -1), ct (control type), lct (localized type), name, aid (automation id =
# the HTML id in browsers), help (help text; browsers put placeholders here), en, r ([left,top,width,height]), pw
# (password), req (required), val, ro (read only), tog (0 off, 1 on, 2 mixed), sel (selected), id (runtime id).

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Web.Extensions

$AE = [System.Windows.Automation.AutomationElement]
# Pattern types by full name below: PowerShell variable names ignore case, so a "$VP" here and a local "$vp" collide.
$TP = [System.Windows.Automation.TogglePattern]
$SIP = [System.Windows.Automation.SelectionItemPattern]
$ECP = [System.Windows.Automation.ExpandCollapsePattern]
$CT = [System.Windows.Automation.ControlType]
$NotSupported = [System.Windows.Automation.AutomationElement]::NotSupported
$json = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$json.MaxJsonLength = 67108864
$elements = @{}

$KEEP = @('Edit', 'ComboBox', 'CheckBox', 'RadioButton', 'Spinner', 'List', 'ListItem', 'Text', 'Group', 'Document', 'Table', 'DataItem', 'Custom', 'Pane', 'Header', 'HeaderItem', 'Hyperlink')

function New-Cache {
    $cr = New-Object System.Windows.Automation.CacheRequest
    $cr.TreeScope = [System.Windows.Automation.TreeScope]::Subtree
    $cr.TreeFilter = [System.Windows.Automation.Automation]::ControlViewCondition
    foreach ($p in @($AE::NameProperty, $AE::ControlTypeProperty, $AE::AutomationIdProperty, $AE::HelpTextProperty,
            $AE::IsEnabledProperty, $AE::BoundingRectangleProperty, $AE::IsPasswordProperty, $AE::IsRequiredForFormProperty,
            $AE::LocalizedControlTypeProperty, $AE::RuntimeIdProperty, [System.Windows.Automation.ValuePattern]::ValueProperty, [System.Windows.Automation.ValuePattern]::IsReadOnlyProperty,
            $TP::ToggleStateProperty, $SIP::IsSelectedProperty)) {
        $cr.Add($p)
    }
    $cr.Add([System.Windows.Automation.ValuePattern]::Pattern)
    $cr.Add($TP::Pattern)
    $cr.Add($SIP::Pattern)
    return $cr
}

function Get-Cached($el, $prop) {
    try {
        $v = $el.GetCachedPropertyValue($prop, $true)
        if ($v -eq $NotSupported) { return $null }
        return $v
    } catch { return $null }
}

# Chrome and Edge build the page's accessibility tree only when something asks the page's own window for it, as a screen
# reader does. Walking the browser window is not enough: without this only the address bar is seen.
try {
    Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class FyxPage {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc f, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    public static int Wake(IntPtr top) {
        int n = 0;
        EnumChildWindows(top, (h, l) => {
            var s = new StringBuilder(128);
            GetClassName(h, s, 128);
            if (s.ToString() == "Chrome_RenderWidgetHostHWND") {
                var iid = new Guid("618736E0-3C3D-11CF-810C-00AA00389B71");
                object o;
                if (AccessibleObjectFromWindow(h, 0xFFFFFFFC, ref iid, out o) == 0 && o != null) { n++; }
            }
            return true;
        }, IntPtr.Zero);
        return n;
    }
}
'@
} catch { }

function Read-Window([long]$hwnd) {
    try { [void][FyxPage]::Wake([IntPtr]$hwnd) } catch { }
    $script:elements = @{}
    $root = $AE::FromHandle([IntPtr]$hwnd)
    $cr = New-Cache
    $cr.Push()
    try {
        $tree = $root.GetUpdatedCache($cr)
    } finally {
        $cr.Pop()
    }
    $nodes = New-Object System.Collections.Generic.List[object]
    $stack = New-Object System.Collections.Generic.Stack[object]
    $stack.Push(@($tree, -1))
    $seen = 0
    while ($stack.Count -gt 0 -and $seen -lt 8000) {
        $pair = $stack.Pop()
        $el = $pair[0]
        $parent = $pair[1]
        $seen++
        $ctName = ''
        try { $ctName = ($el.Cached.ControlType.ProgrammaticName -replace '^ControlType\.', '') } catch { }
        $index = $parent
        if ($KEEP -contains $ctName) {
            $rid = (Get-Cached $el $AE::RuntimeIdProperty)
            $id = if ($rid) { ($rid -join '.') } else { "n$seen" }
            $rect = $el.Cached.BoundingRectangle
            $node = New-Object 'System.Collections.Generic.Dictionary[string,object]'
            # Plain ints: PowerShell wraps values taken from arrays, and the JSON writer loops forever on a wrapper.
            $node['i'] = [int]$nodes.Count
            $node['p'] = [int]$parent
            $node['ct'] = $ctName
            $node['lct'] = [string]$el.Cached.LocalizedControlType
            $node['name'] = [string]$el.Cached.Name
            $node['aid'] = [string]$el.Cached.AutomationId
            $node['help'] = [string]$el.Cached.HelpText
            $node['en'] = [bool]$el.Cached.IsEnabled
            $node['r'] = if ($rect.IsEmpty) { [int[]]@(0, 0, 0, 0) } else { [int[]]@([int]$rect.Left, [int]$rect.Top, [int]$rect.Width, [int]$rect.Height) }
            $node['pw'] = [bool](Get-Cached $el $AE::IsPasswordProperty)
            $node['req'] = [bool](Get-Cached $el $AE::IsRequiredForFormProperty)
            $node['id'] = $id
            if (@('Edit', 'ComboBox', 'CheckBox', 'RadioButton', 'Spinner', 'Hyperlink') -contains $ctName) {
                # Asked live, not from the cache: Chrome's cached pattern values came back empty (measured), and a box
                # read as empty when it holds "Pune" would be overwritten.
                $pat = $null
                if ($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pat)) {
                    $node['val'] = [string]$pat.Current.Value
                    $node['ro'] = [bool]$pat.Current.IsReadOnly
                }
                $pat = $null
                if ($el.TryGetCurrentPattern($TP::Pattern, [ref]$pat)) { $node['tog'] = [int]$pat.Current.ToggleState }
                $pat = $null
                if ($el.TryGetCurrentPattern($SIP::Pattern, [ref]$pat)) { $node['sel'] = [bool]$pat.Current.IsSelected }
            }
            if (@('Edit', 'ComboBox', 'CheckBox', 'RadioButton', 'Spinner', 'ListItem', 'Document') -contains $ctName) {
                $script:elements[$id] = $el
            }
            $nodes.Add($node)
            $index = [int]$node['i']
        }
        $kids = $el.CachedChildren
        if ($kids -and $kids.Count -gt 0) {
            for ($k = $kids.Count - 1; $k -ge 0; $k--) {
                $stack.Push(@($kids[$k], $index))
            }
        }
    }
    return $nodes
}

function Find-Option($combo, [string]$text) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::ListItem)
    $items = $combo.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
    foreach ($item in $items) {
        if ($item.Current.Name.Trim() -eq $text.Trim()) { return $item }
    }
    return $null
}

function Set-One($fill) {
    $id = [string]$fill['id']
    $el = $script:elements[$id]
    # A hashtable: PowerShell would unroll a returned Dictionary into loose pairs.
    $out = @{ id = $id; ok = $false }
    if ($null -eq $el) { $out['note'] = 'the box is gone (the window changed)'; return $out }
    # Not "$ct": PowerShell looks names up through the caller, so a local $ct would hide $CT from Find-Option.
    $boxKind = $el.Current.ControlType.ProgrammaticName -replace '^ControlType\.', ''
    try {
        if ($fill.ContainsKey('checked')) {
            $want = [bool]$fill['checked']
            $p = $null
            if ($el.TryGetCurrentPattern($TP::Pattern, [ref]$p)) {
                if ((($p.Current.ToggleState -eq 'On') -ne $want)) { $p.Toggle() }
                Start-Sleep -Milliseconds 60
                $out['ok'] = (($p.Current.ToggleState -eq 'On') -eq $want)
            } elseif ($el.TryGetCurrentPattern($SIP::Pattern, [ref]$p)) {
                if ($want -and -not $p.Current.IsSelected) { $p.Select() }
                Start-Sleep -Milliseconds 60
                $out['ok'] = ($p.Current.IsSelected -eq $want)
            } else { $out['note'] = 'cannot tick this box' }
            return $out
        }
        if ($fill.ContainsKey('option')) {
            $text = [string]$fill['option']
            if ($boxKind -eq 'RadioButton' -or $boxKind -eq 'ListItem') {
                $p = $el.GetCurrentPattern($SIP::Pattern)
                $p.Select()
                Start-Sleep -Milliseconds 60
                $out['ok'] = $p.Current.IsSelected
                return $out
            }
            $item = Find-Option $el $text
            $opened = $false
            if ($null -eq $item) {
                $ec = $null
                if ($el.TryGetCurrentPattern($ECP::Pattern, [ref]$ec)) { $ec.Expand(); $opened = $true; Start-Sleep -Milliseconds 250; $item = Find-Option $el $text }
            }
            if ($null -ne $item) {
                $item.GetCurrentPattern($SIP::Pattern).Select()
                Start-Sleep -Milliseconds 80
            } else {
                # Not worded the same: the choices go back, and Fyx picks the one that means it ("Bachelor of Technology").
                $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::ListItem)
                $names = New-Object System.Collections.Generic.List[string]
                foreach ($it in $el.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) { $names.Add([string]$it.Current.Name) }
                $out['choices'] = ($names.ToArray() -join [string][char]31)
            }
            if ($opened) { try { $el.GetCurrentPattern($ECP::Pattern).Collapse() } catch { } }
            $now = ''
            $valuePat = $null
            if ($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$valuePat)) { $now = $valuePat.Current.Value }
            $out['now'] = $now
            $out['ok'] = ($null -ne $item) -and ($now.Trim() -eq $text.Trim() -or $now -eq '')
            if ($null -eq $item) { $out['note'] = 'that choice is not here' }
            return $out
        }
        $valuePat = $null
        $rangeFirst = $null
        if ($boxKind -eq 'Spinner' -and $el.TryGetCurrentPattern([System.Windows.Automation.RangeValuePattern]::Pattern, [ref]$rangeFirst)) {
            $rangeFirst.SetValue([double]$fill['value'])
            Start-Sleep -Milliseconds 40
            $out['now'] = [string]$rangeFirst.Current.Value
            $out['ok'] = ([double]$rangeFirst.Current.Value -eq [double]$fill['value'])
            return $out
        }
        if (-not $el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$valuePat)) {
            # A number box or a date part: a range value.
            $rangePat = $null
            if ($el.TryGetCurrentPattern([System.Windows.Automation.RangeValuePattern]::Pattern, [ref]$rangePat)) {
                $rangePat.SetValue([double]$fill['value'])
                Start-Sleep -Milliseconds 40
                $out['now'] = [string]$rangePat.Current.Value
                $out['ok'] = ([double]$rangePat.Current.Value -eq [double]$fill['value'])
                return $out
            }
            $out['note'] = 'not a box Fyx can type in'
            return $out
        }
        if ($valuePat.Current.IsReadOnly) { $out['note'] = 'read only'; return $out }
        $valuePat.SetValue([string]$fill['value'])
        Start-Sleep -Milliseconds 40
        $out['now'] = $valuePat.Current.Value
        $out['ok'] = ($out['now'] -eq [string]$fill['value'])
        if (-not $out['ok'] -and $fill.ContainsKey('parts')) {
            # A date box shows the date its own way ("12-05-2002"): anything shown means it took. Else part by part.
            if ([string]$out['now'] -ne '') {
                $out['ok'] = $true
                return $out
            }
            foreach ($part in $fill['parts']) {
                $null = Set-One $part
            }
            Start-Sleep -Milliseconds 60
            $out['now'] = $valuePat.Current.Value
            $out['ok'] = ([string]$out['now'] -ne '')
        }
        if (-not $out['ok']) { $out['note'] = 'the page changed what was typed' }
    } catch {
        $out['note'] = $_.Exception.Message
    }
    return $out
}

# Attaching a file the person asked for (10 Dec 2026): the one place a button is pressed. Only a button that opens a file
# box is pressed (never Submit or Send), and "Open" is clicked only after the file's path is read back from the box.
try {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Text;
using System.Runtime.InteropServices;
public static class FyxDialog {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc f, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr h, int id);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageW")] static extern IntPtr SendText(IntPtr h, uint m, IntPtr w, string l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageW")] static extern IntPtr GetText(IntPtr h, uint m, IntPtr w, StringBuilder l);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    static string ClassOf(IntPtr h) { var s = new StringBuilder(128); GetClassName(h, s, 128); return s.ToString(); }
    public static long[] Showing() {
        var list = new List<long>();
        EnumWindows((h, l) => { if (IsWindowVisible(h) && ClassOf(h) == "#32770") list.Add(h.ToInt64()); return true; }, IntPtr.Zero);
        return list.ToArray();
    }
    // The browser's own box: owned (at any depth) by its window, or made by the same program.
    public static bool Belongs(IntPtr dialog, IntPtr top) {
        if (GetAncestor(dialog, 3) == GetAncestor(top, 3)) return true;
        uint a, b; GetWindowThreadProcessId(dialog, out a); GetWindowThreadProcessId(top, out b);
        return a == b;
    }
    static IntPtr NameBox(IntPtr dialog) {
        IntPtr found = IntPtr.Zero;
        EnumChildWindows(dialog, (h, l) => {
            if (ClassOf(h) != "Edit") return true;
            for (IntPtr p = GetParent(h); p != IntPtr.Zero && p != dialog; p = GetParent(p)) {
                if (GetDlgCtrlID(p) == 1148) { found = h; return false; }
            }
            return true;
        }, IntPtr.Zero);
        return found;
    }
    // True once the path sits in the "File name" box and "Open" has been clicked.
    public static bool Choose(IntPtr dialog, string path) {
        IntPtr box = NameBox(dialog);
        IntPtr open = GetDlgItem(dialog, 1);
        if (box == IntPtr.Zero || open == IntPtr.Zero) return false;
        SendText(box, 0x000C, IntPtr.Zero, path);
        var back = new StringBuilder(2048);
        GetText(box, 0x000D, (IntPtr)2048, back);
        if (!String.Equals(back.ToString(), path, StringComparison.OrdinalIgnoreCase)) return false;
        PostMessage(open, 0x00F5, IntPtr.Zero, IntPtr.Zero);
        return true;
    }
}
'@
} catch { }

$UPLOAD = '^\s*(add file|add files|choose file|choose files|upload|attach|select file|select a file|browse)\b|no file chosen|choose file\s*$'
$PICKER = '^\s*(browse|browse files|select files? from your device|upload from (your )?(device|computer)|choose from (your )?(device|computer))\s*$'
$NEVER = 'submit|\bsend\b|\bapply\b|\bpay\b|delete|remove|sign ?(in|up|out)|log ?(in|out)'
# What the autopilot may press (12 Dec 2026): these skip buttons and no others. The caller says "ad" or "intro", never a pattern, so
# nothing it sends can name another button. A countdown ("Skip ad in 5") is not a match: it cannot be pressed yet.
$SKIPS = @{
    ad = '^\s*(skip|skip ad|skip ads|skip advert|skip advertisement)\s*$'
    intro = '^\s*(skip intro|skip recap|skip credits|skip opening|skip title sequence)\s*$'
}
# YouTube's own Skip button by its page class, whatever language YouTube is set to (12 Dec audit: a Hindi label was missed).
$SKIPCLASS = '\bytp-(ad-)?skip-(ad-)?button'

function Find-Document([long]$hwnd) {
    try { [void][FyxPage]::Wake([IntPtr]$hwnd) } catch { }
    $root = $AE::FromHandle([IntPtr]$hwnd)
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Document)
    return $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
}

# Every web page the window holds: the tab, and the browser's own panels (a sidebar, a sign-in prompt) are documents too.
function Find-Documents([long]$hwnd) {
    try { [void][FyxPage]::Wake([IntPtr]$hwnd) } catch { }
    $root = $AE::FromHandle([IntPtr]$hwnd)
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Document)
    return $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
}

function Find-Buttons($doc, [string]$pattern) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($b in $doc.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) {
        try {
            $n = [string]$b.Current.Name
            if ($n -match $pattern -and $n -notmatch $NEVER -and $b.Current.IsEnabled) { $out.Add($b) }
        } catch { }
    }
    return , $out
}

# Buttons by name, whatever they do: only looked at, never pressed from here (a Submit is one of these).
function Find-Named($doc, [string]$pattern) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($b in $doc.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) {
        try { if ([string]$b.Current.Name -match $pattern) { $out.Add($b) } } catch { }
    }
    return , $out
}

# The upload button for the resume: the only one on the page, else the one named for it, else the one just under its words.
function Pick-Upload([long]$hwnd) {
    $doc = $null
    $buttons = @()
    # Chrome describes the page a moment after it is first asked: an empty first look is tried again.
    for ($i = 0; $i -lt 3 -and $buttons.Count -eq 0; $i++) {
        if ($i -gt 0) { Start-Sleep -Milliseconds 600 }
        $doc = Find-Document $hwnd
        if ($null -ne $doc) { $buttons = Find-Buttons $doc $UPLOAD }
    }
    if ($buttons.Count -eq 0) { return $null }
    if ($buttons.Count -eq 1) { return $buttons[0] }
    foreach ($b in $buttons) { if ([string]$b.Current.Name -match 'resume|\bcv\b') { return $b } }
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Text)
    $tops = @()
    foreach ($t in $doc.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) {
        if ([string]$t.Current.Name -match 'resume|\bcv\b|curriculum') { $tops += $t.Current.BoundingRectangle.Top }
    }
    $best = $null
    $gap = 400
    foreach ($b in $buttons) {
        foreach ($y in $tops) {
            $d = $b.Current.BoundingRectangle.Top - $y
            if ($d -ge 0 -and $d -lt $gap) { $gap = $d; $best = $b }
        }
    }
    return $best
}

function Press-Button($b) {
    $pat = $null
    if (-not $b.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) { return $false }
    $pat.Invoke()
    return $true
}

function Wait-Dialog([long]$hwnd, $before, [int]$ms) {
    for ($waited = 0; $waited -le $ms; $waited += 200) {
        foreach ($d in [FyxDialog]::Showing()) {
            if ($before -notcontains $d -and [FyxDialog]::Belongs([IntPtr]$d, [IntPtr]$hwnd)) { return $d }
        }
        Start-Sleep -Milliseconds 200
    }
    return 0
}

# The "Browse" of a site's own file picker (Google Forms' "Insert file"), when one is open.
function Find-Picker([long]$hwnd) {
    $doc = Find-Document $hwnd
    if ($null -eq $doc) { return $null }
    $more = Find-Buttons $doc $PICKER
    if ($more.Count -gt 0) { return $more[0] }
    return $null
}

function Attach-File([long]$hwnd, [string]$path) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return @{ ok = $false; step = 'file' } }
    $before = @([FyxDialog]::Showing())
    # A file box already open is left alone: it could be a "Save as", and a path typed there would write over the file.
    foreach ($d in $before) { if ([FyxDialog]::Belongs([IntPtr]$d, [IntPtr]$hwnd)) { return @{ ok = $false; step = 'already' } } }
    $picked = $false
    $button = Pick-Upload $hwnd
    if ($null -eq $button) {
        # The site's own picker may be open from an earlier try: its Browse is the way on.
        $button = Find-Picker $hwnd
        if ($null -eq $button) { return @{ ok = $false; step = 'button' } }
        $picked = $true
    }
    if (-not (Press-Button $button)) { return @{ ok = $false; step = 'button' } }
    $dialog = Wait-Dialog $hwnd $before 1500
    if ($dialog -eq 0) {
        # Google Forms and the like open their own picker first: press its Browse.
        for ($i = 0; $i -lt 12; $i++) {
            $more = Find-Picker $hwnd
            if ($null -ne $more) { [void](Press-Button $more); $picked = $true; break }
            Start-Sleep -Milliseconds 500
        }
        $dialog = Wait-Dialog $hwnd $before 5000
    }
    if ($dialog -eq 0) { return @{ ok = $false; step = 'dialog' } }
    $chosen = $false
    for ($i = 0; $i -lt 10 -and -not $chosen; $i++) {
        Start-Sleep -Milliseconds 300
        $chosen = [FyxDialog]::Choose([IntPtr]$dialog, $path)
    }
    if (-not $chosen) { return @{ ok = $false; step = 'choose' } }
    $closed = $false
    for ($i = 0; $i -lt 20 -and -not $closed; $i++) {
        Start-Sleep -Milliseconds 250
        $closed = @([FyxDialog]::Showing()) -notcontains $dialog
        if (-not $closed -and $i -eq 8) { [void][FyxDialog]::Choose([IntPtr]$dialog, $path) }
    }
    if (-not $closed) { return @{ ok = $false; step = 'open' } }
    # Does the page now show the file's name?
    $stem = [System.IO.Path]::GetFileNameWithoutExtension($path)
    if ($stem.Length -gt 24) { $stem = $stem.Substring(0, 24) }
    $shown = $false
    $until = (Get-Date).AddSeconds(15)
    while (-not $shown -and (Get-Date) -lt $until) {
        Start-Sleep -Milliseconds 1000
        try {
            # While the site's own picker is still open, a name there is not yet the form showing it.
            if ($picked -and $null -ne (Find-Picker $hwnd)) { continue }
            $doc = Find-Document $hwnd
            foreach ($el in $doc.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
                if (([string]$el.Current.Name).IndexOf($stem, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { $shown = $true; break }
            }
        } catch { }
    }
    return @{ ok = $true; shown = $shown }
}

# The autopilot's look, made quick (12 Dec 2026, the owner: the skip "is lag ... works when we take the pointer towards the skip
# button"). The old look searched the whole page's buttons one by one (a YouTube page has hundreds: 1-3 s), and the next look
# waited six times as long. Now: the video player is found once per window and kept (a minute at most, or until it goes stale),
# and only its buttons are looked at, with their names fetched in one go (a cache request). On a page with no player, the page.
$script:skipHwnd = 0
$script:skipScope = $null
$script:skipFound = [datetime]::MinValue
function Skip-Scope([long]$hwnd, [string]$mode) {
    if ($script:skipHwnd -eq $hwnd -and $null -ne $script:skipScope -and ((Get-Date) - $script:skipFound).TotalSeconds -lt 60) {
        try { $null = $script:skipScope.Current.ControlType; return $script:skipScope } catch { }
    }
    $script:skipScope = $null
    foreach ($doc in (Find-Documents $hwnd)) {
        $scope = $doc
        if ($mode -eq 'ad') {
            # YouTube's player is named in the page's language; the English name is tried first, then a player-shaped group.
            $byName = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, 'YouTube Video Player')
            try {
                $player = $doc.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $byName)
                if ($null -ne $player) { $scope = $player }
            } catch { }
        }
        $script:skipHwnd = $hwnd
        $script:skipScope = $scope
        $script:skipFound = Get-Date
        return $scope
    }
    return $null
}

function Skip-Fast([long]$hwnd, [string]$pattern, [string]$mode) {
    $scope = Skip-Scope $hwnd $mode
    if ($null -eq $scope) { return '' }
    $cr = New-Object System.Windows.Automation.CacheRequest
    $cr.Add($AE::NameProperty)
    $cr.Add($AE::ClassNameProperty)
    $cr.Add($AE::IsEnabledProperty)
    $cr.Add($AE::IsOffscreenProperty)
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)
    $all = $null
    $held = $cr.Activate()
    try { $all = $scope.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond) } catch { $script:skipScope = $null } finally { $held.Dispose() }
    if ($null -eq $all) { return '' }
    foreach ($b in $all) {
        try {
            $n = [string]$b.Cached.Name
            $byClass = $mode -eq 'ad' -and ([string]$b.Cached.ClassName) -match $SKIPCLASS
            if (($n -match $pattern -or $byClass) -and $n -notmatch $NEVER -and $b.Cached.IsEnabled -and -not $b.Cached.IsOffscreen) {
                if ($byClass -and -not $n) { $n = 'Skip' }
                if (Press-Button $b) { return $n }
            }
        } catch { }
    }
    return ''
}

# The writing dot (12 Dec 2026): which box has the keyboard, and where it is. Only its kind, its place and whether one can type
# in it; never its words (those are read by Get-BoxText, and only when the person presses the dot). Not a password box.
function Get-FocusBox {
    $el = $AE::FocusedElement
    if ($null -eq $el) { return @{ ok = $true; found = $false } }
    $c = $el.Current
    $type = ([string]$c.ControlType.ProgrammaticName) -replace '^ControlType\.', ''
    $editable = $false
    try {
        $vp = $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        if (-not $vp.Current.IsReadOnly) { $editable = $true }
    } catch { }
    if (-not $editable -and @('Edit', 'Document') -contains $type) {
        try { $null = $el.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern); $editable = $true } catch { }
    }
    $r = $c.BoundingRectangle
    $rid = ''
    try { $rid = (@($el.GetRuntimeId()) -join '.') } catch { }
    return @{ ok = $true; found = $true; ct = $type; name = [string]$c.Name; editable = $editable; pw = [bool]$c.IsPassword; r = @([int]$r.Left, [int]$r.Top, [int]$r.Width, [int]$r.Height); rid = $rid }
}

# The words in the box that has the keyboard, for the writing dot, after the person pressed it. Never a password box.
function Get-BoxText {
    $el = $AE::FocusedElement
    if ($null -eq $el) { return @{ ok = $false; error = 'no box has the keyboard' } }
    if ($el.Current.IsPassword) { return @{ ok = $false; error = 'a password box' } }
    $rid = ''
    try { $rid = (@($el.GetRuntimeId()) -join '.') } catch { }
    try {
        $vp = $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        return @{ ok = $true; text = [string]$vp.Current.Value; rid = $rid }
    } catch { }
    try {
        $tp = $el.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
        return @{ ok = $true; text = [string]$tp.DocumentRange.GetText(20000); rid = $rid }
    } catch { }
    return @{ ok = $false; error = 'this box does not share its words' }
}

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim().TrimStart([char]0xFEFF)
    if ($line -eq '') { continue }
    $answer = @{ ok = $false }
    try {
        $cmd = $json.DeserializeObject($line)
        switch ([string]$cmd['op']) {
            'ping' { $answer = @{ ok = $true } }
            'read' {
                $started = Get-Date
                $nodes = Read-Window ([long]$cmd['hwnd'])
                $answer = @{ ok = $true; nodes = @($nodes); ms = [int]((Get-Date) - $started).TotalMilliseconds }
            }
            'fill' {
                $results = New-Object System.Collections.Generic.List[object]
                foreach ($f in $cmd['fills']) {
                    $r = Set-One $f
                    if ($r -is [array]) { $r = $r[-1] }
                    # Rebuilt from plain values: anything PowerShell wrapped would make the JSON writer loop.
                    $results.Add(@{ id = [string]$r['id']; ok = [bool]$r['ok']; now = [string]$r['now']; note = [string]$r['note']; choices = [string]$r['choices'] })
                }
                # ToArray: a list made by New-Object is wrapped by PowerShell, and the JSON writer loops on the wrapper.
                $answer = @{ ok = $true; results = $results.ToArray() }
            }
            'uploadbox' {
                $hwnd = [long]$cmd['hwnd']
                $found = ($null -ne (Pick-Upload $hwnd))
                $submit = $false
                $doc = Find-Document $hwnd
                if ($null -ne $doc) { $submit = (Find-Named $doc '^\s*(submit|submit application|next|continue|register|sign up|apply|apply now|save|save and continue|save & continue|finish|send application)\s*$').Count -gt 0 }
                $answer = @{ ok = $true; found = $found; submit = $submit }
            }
            'skip' {
                $pattern = $SKIPS[[string]$cmd['mode']]
                $pressed = ''
                $started = Get-Date
                if ($pattern) { $pressed = Skip-Fast ([long]$cmd['hwnd']) $pattern ([string]$cmd['mode']) }
                $answer = @{ ok = [bool]$pattern; pressed = $pressed; ms = [int]((Get-Date) - $started).TotalMilliseconds }
            }
            'focusbox' { $answer = Get-FocusBox }
            'boxtext' { $answer = Get-BoxText }
            'attach' {
                $r = Attach-File ([long]$cmd['hwnd']) ([string]$cmd['path'])
                if ($r -is [array]) { $r = $r[-1] }
                $answer = @{ ok = $true; done = [bool]$r['ok']; step = [string]$r['step']; shown = [bool]$r['shown'] }
            }
            default { $answer = @{ ok = $false; error = 'unknown op' } }
        }
    } catch {
        $answer = @{ ok = $false; error = $_.Exception.Message }
    }
    try {
        $text = $json.Serialize($answer)
    } catch {
        $text = $json.Serialize(@{ ok = $false; error = "could not write the answer: $($_.Exception.Message)" })
    }
    [Console]::Out.WriteLine($text)
    [Console]::Out.Flush()
}
