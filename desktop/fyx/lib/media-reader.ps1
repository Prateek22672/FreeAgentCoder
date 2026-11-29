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
    public static bool Muted() {
        var enumerator = (IFyxDeviceEnumerator)(new FyxDeviceEnumerator());
        IFyxDevice device;
        enumerator.GetDefaultAudioEndpoint(0, 1, out device);
        var id = typeof(IFyxEndpointVolume).GUID;
        object o;
        device.Activate(ref id, 23, IntPtr.Zero, out o);
        bool muted;
        ((IFyxEndpointVolume)o).GetMute(out muted);
        return muted;
    }
}
'@

$last = ''
while ($true) {
    $state = [ordered]@{ status = 'none' }
    try {
        $session = $manager.GetCurrentSession()
        if ($session) {
            $info = $session.GetPlaybackInfo()
            $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $state = [ordered]@{ status = [string]$info.PlaybackStatus; app = [string]$session.SourceAppUserModelId; title = [string]$props.Title; artist = [string]$props.Artist }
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
    $json = $state | ConvertTo-Json -Compress
    if ($json -ne $last) {
        $last = $json
        [Console]::Out.WriteLine($json)
        [Console]::Out.Flush()
    }
    Start-Sleep -Milliseconds 1500
}
