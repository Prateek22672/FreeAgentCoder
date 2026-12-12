# What is playing (Windows' own "now playing", as its volume flyout shows it) and whether sound is muted, written as one
# line of JSON whenever it changes. It only reads: play, pause, next and mute are the keyboard's media keys (lib/desk.js).
$ErrorActionPreference = 'SilentlyContinue'
# Titles keep their emoji and accents on the way to Fyx.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    [void]$task.Wait(3000)
    $task.Result
}
[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$manager = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFyxEndpointVolume {
    int RegisterControlChangeNotify(IntPtr n);
    int UnregisterControlChangeNotify(IntPtr n);
    int GetChannelCount(out uint c);
    int SetMasterVolumeLevel(float l, ref Guid g);
    int SetMasterVolumeLevelScalar(float l, ref Guid g);
    int GetMasterVolumeLevel(out float l);
    int GetMasterVolumeLevelScalar(out float l);
    int SetChannelVolumeLevel(uint c, float l, ref Guid g);
    int SetChannelVolumeLevelScalar(uint c, float l, ref Guid g);
    int GetChannelVolumeLevel(uint c, out float l);
    int GetChannelVolumeLevelScalar(uint c, out float l);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFyxDevice {
    int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFyxDeviceEnumerator {
    int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
    int GetDefaultAudioEndpoint(int flow, int role, out IFyxDevice device);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class FyxDeviceEnumerator { }
public static class FyxSound {
    static IFyxEndpointVolume Endpoint() {
        var enumerator = (IFyxDeviceEnumerator)(new FyxDeviceEnumerator());
        IFyxDevice device;
        enumerator.GetDefaultAudioEndpoint(0, 1, out device);
        var id = typeof(IFyxEndpointVolume).GUID;
        object o;
        device.Activate(ref id, 23, IntPtr.Zero, out o);
        return (IFyxEndpointVolume)o;
    }
    public static bool Muted() {
        bool muted;
        Endpoint().GetMute(out muted);
        return muted;
    }
    public static int Volume() {
        float level;
        Endpoint().GetMasterVolumeLevelScalar(out level);
        return (int)Math.Round(level * 100);
    }
    public static void SetVolume(int percent) {
        var none = Guid.Empty;
        Endpoint().SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, percent)) / 100f, ref none);
    }
    public static void SetMute(bool on) {
        var none = Guid.Empty;
        Endpoint().SetMute(on, ref none);
    }
}
'@

# The island's volume (0.8.56): Fyx writes "volume 40" or "mute on|off" to this file beside the script, and it is set here
# straight through Windows' own sound settings, with no volume keys (they pop up Windows' own volume box).
$soundFile = Join-Path $PSScriptRoot 'fyx-sound-cmd.txt'
function Set-Sound {
    if (-not (Test-Path -LiteralPath $soundFile)) { return $false }
    $line = ''
    try { $line = [string](Get-Content -LiteralPath $soundFile -Raw) } catch { }
    Remove-Item -LiteralPath $soundFile -Force -ErrorAction SilentlyContinue
    $parts = $line.Trim() -split '\s+'
    try {
        if ($parts[0] -eq 'volume' -and $parts.Count -gt 1) { [FyxSound]::SetVolume([int]$parts[1]); [FyxSound]::SetMute($false) }
        elseif ($parts[0] -eq 'mute' -and $parts.Count -gt 1) { [FyxSound]::SetMute($parts[1] -eq 'on') }
    } catch { }
    return $true
}

# The track's picture (album art, or a video's thumbnail) for the island's tile (1.0.12, the owner: "add the audio or any
# video's thumbnail here instead of leaving it blank"). Saved once a track beside this script, the one before removed. The
# stream comes back as a bare COM object whose members PowerShell cannot see, so they are reached through the interfaces.
[void][Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.IContentTypeProvider, Windows.Storage.Streams, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$artKey = ''
$artFile = ''
$artTries = 0
$artSeq = 0
function Save-Art($thumb) {
    try {
        $stream = Await ($thumb.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $stream) { return '' }
        $size = [uint32]([Windows.Storage.Streams.IRandomAccessStream].GetProperty('Size').GetValue($stream))
        if ($size -le 0 -or $size -gt 4MB) { return '' }
        $type = [string]([Windows.Storage.Streams.IContentTypeProvider].GetProperty('ContentType').GetValue($stream))
        $inStream = [Windows.Storage.Streams.IRandomAccessStream].GetMethod('GetInputStreamAt').Invoke($stream, @([uint64]0))
        $reader = [Windows.Storage.Streams.DataReader]::new($inStream)
        $loaded = Await ($reader.LoadAsync($size)) ([uint32])
        if (-not $loaded) { return '' }
        $bytes = New-Object byte[] $loaded
        $reader.ReadBytes($bytes)
        $script:artSeq++
        $ext = 'img'
        if ($type -match 'png') { $ext = 'png' } elseif ($type -match 'jpe?g') { $ext = 'jpg' }
        Get-ChildItem -LiteralPath $PSScriptRoot -Filter 'fyx-media-art-*' | Remove-Item -Force -ErrorAction SilentlyContinue
        $file = Join-Path $PSScriptRoot ('fyx-media-art-' + $script:artSeq + '.' + $ext)
        [System.IO.File]::WriteAllBytes($file, $bytes)
        return $file
    } catch { return '' }
}

$last = ''
$watcher = New-Object System.IO.FileSystemWatcher $PSScriptRoot, 'fyx-sound-cmd.txt'
while ($true) {
    $state = [ordered]@{ status = 'none' }
    try {
        $session = $manager.GetCurrentSession()
        if ($session) {
            $info = $session.GetPlaybackInfo()
            $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $state = [ordered]@{ status = [string]$info.PlaybackStatus; app = [string]$session.SourceAppUserModelId; title = [string]$props.Title; artist = [string]$props.Artist }
            # A browser often sends the picture a moment after the title: looked for again while it has none (three tries).
            $key = "$($state.app)|$($state.title)|$($state.artist)"
            if ($key -ne $artKey) { $artKey = $key; $artFile = ''; $artTries = 0 }
            if (-not $artFile -and $artTries -lt 3 -and $props.Thumbnail) {
                $artTries++
                $artFile = Save-Art $props.Thumbnail
            }
            if ($artFile) { $state.art = $artFile }
            # Where the track is and how long it is, for the island's progress (0.8.49). The position to five seconds, so a
            # line goes out at most every five seconds while it plays; the island moves the time on between them.
            try {
                $tl = $session.GetTimelineProperties()
                if ($tl.EndTime.TotalSeconds -gt 0) {
                    $state.position = [math]::Round($tl.Position.TotalSeconds / 5) * 5
                    $state.end = [math]::Round($tl.EndTime.TotalSeconds)
                }
            } catch { }
        }
    } catch { }
    try { $state.muted = [FyxSound]::Muted() } catch { }
    try { $state.volume = [FyxSound]::Volume() } catch { }
    $json = $state | ConvertTo-Json -Compress
    if ($json -ne $last) {
        $last = $json
        [Console]::Out.WriteLine($json)
        [Console]::Out.Flush()
    }
    # A volume asked for on the island is set within a fifth of a second, and the new level goes out at once. Waiting is a
    # file watcher, not a sleep loop: nothing runs until the command file appears. With nothing playing the next look is
    # five seconds away, paused three, playing a second and a half (a track change is seen within that).
    $wait = 1500
    if ($state.status -eq 'none') { $wait = 5000 } elseif ($state.status -ne 'Playing') { $wait = 3000 }
    if (Set-Sound) { continue }
    $null = $watcher.WaitForChanged([System.IO.WatcherChangeTypes]::All, $wait)
    Start-Sleep -Milliseconds 40
    [void](Set-Sound)
}
