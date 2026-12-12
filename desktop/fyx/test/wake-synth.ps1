# Speaks each line of a list into WAV files with Windows' own voices, for test/wake-check.js. Nothing is played aloud:
# the voices write straight to files (Fyx never makes a sound, and neither do its tests).
#   -List  a JSON file: [{ "id": "...", "text": "..." }, ...]
#   -Out   the folder for the WAV files; a manifest.json there lists them.
param([Parameter(Mandatory = $true)][string]$List, [Parameter(Mandatory = $true)][string]$Out, [int[]]$Rates = @(-2, 0, 3))

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$lines = Get-Content -Raw -Path $List | ConvertFrom-Json
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' } | ForEach-Object { $_.VoiceInfo.Name })
# 16 kHz, 16-bit mono: what a microphone gives the recognizer.
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$made = @()
foreach ($voice in $voices) {
    $synth.SelectVoice($voice)
    $short = ($voice -split ' ')[1]
    foreach ($rate in $Rates) {
        $synth.Rate = $rate
        foreach ($line in $lines) {
            $file = Join-Path $Out ("{0}-{1}-r{2}.wav" -f $line.id, $short, $rate)
            $synth.SetOutputToWaveFile($file, $format)
            $synth.Speak([string]$line.text)
            $synth.SetOutputToNull()
            $made += [pscustomobject]@{ id = $line.id; voice = $short; rate = $rate; file = $file }
        }
    }
}
$synth.Dispose()
$made | ConvertTo-Json -Depth 3 | Set-Content -Encoding utf8 -Path (Join-Path $Out 'manifest.json')
Write-Output "MADE $($made.Count)"
