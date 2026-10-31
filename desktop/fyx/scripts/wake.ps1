# Listens for "Hey Fyx" with Windows' own offline speech recognizer. Prints, one per line:
#   READY                      listening
#   LEVEL <0-100>              how loud the microphone is, when it changes (for the check in Settings)
#   WAKE <confidence> <text>   heard it, sure enough
#   MISS <confidence> <text>   heard something like it, not sure enough
#   ERROR <message>
# Nothing is recorded or sent anywhere: the recognizer runs on this computer and knows only these few phrases.
param([double]$MinConfidence = 0.6, [string]$WaveFile = '', [switch]$Debug)

$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Speech
    $info = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() |
        Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' } |
        Select-Object -First 1
    if (-not $info) {
        [Console]::Out.WriteLine('ERROR Windows has no English speech recognizer installed.')
        exit 2
    }
    $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($info)

    $wake = New-Object System.Speech.Recognition.Choices
    $wake.Add([string[]]@('hey fix', 'hey fyx', 'hi fix', 'okay fix'))
    $builder = New-Object System.Speech.Recognition.GrammarBuilder
    $builder.Culture = $info.Culture
    $builder.Append($wake)
    $grammar = New-Object System.Speech.Recognition.Grammar($builder)
    $grammar.Name = 'wake'
    $engine.LoadGrammar($grammar)

    # Ordinary words compete with the phrase, so everyday talk ("hey, fix it") is not taken for it.
    $other = New-Object System.Speech.Recognition.Choices
    $other.Add([string[]]@('hello', 'yes', 'no', 'thanks', 'fix it', 'hey fix it', 'fix this', 'hey fix this', 'okay'))
    $builder2 = New-Object System.Speech.Recognition.GrammarBuilder
    $builder2.Culture = $info.Culture
    $builder2.Append($other)
    $grammar2 = New-Object System.Speech.Recognition.Grammar($builder2)
    $grammar2.Name = 'other'
    $engine.LoadGrammar($grammar2)

    # Let low-confidence matches through as results, so they can be shown and the bar set to this voice.
    try { $engine.UpdateRecognizerSetting('CFGConfidenceRejectionThreshold', 20) } catch { }

    if ($WaveFile) { $engine.SetInputToWaveFile($WaveFile) } else { $engine.SetInputToDefaultAudioDevice() }
    Register-ObjectEvent -InputObject $engine -EventName SpeechRecognized -SourceIdentifier heard | Out-Null
    Register-ObjectEvent -InputObject $engine -EventName SpeechRecognitionRejected -SourceIdentifier missed | Out-Null
    Register-ObjectEvent -InputObject $engine -EventName RecognizeCompleted -SourceIdentifier completed | Out-Null
    $engine.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
} catch {
    [Console]::Out.WriteLine("ERROR $($_.Exception.Message)")
    exit 1
}

function Say([string]$line) { [Console]::Out.WriteLine($line); [Console]::Out.Flush() }

Say 'READY'
$lastLevel = -10
$done = $false
while (-not $done) {
    # Not $event: PowerShell keeps that name for its own event handlers.
    $ev = Wait-Event -Timeout 0.2
    if ($ev) {
        $result = $ev.SourceEventArgs.Result
        if ($Debug -and $result) { Say "DEBUG $($ev.SourceIdentifier) $($result.Grammar.Name) $([math]::Round($result.Confidence, 2)) $($result.Text)" }
        switch ($ev.SourceIdentifier) {
            'heard' {
                if ($result -and $result.Grammar.Name -eq 'wake') {
                    $c = [math]::Round($result.Confidence, 2)
                    if ($result.Confidence -ge $MinConfidence) { Say "WAKE $c $($result.Text)" } else { Say "MISS $c $($result.Text)" }
                }
            }
            'missed' {
                if ($result) {
                    $near = $result.Alternates | Where-Object { $_.Grammar -and $_.Grammar.Name -eq 'wake' } | Select-Object -First 1
                    if ($near) { Say "MISS $([math]::Round($near.Confidence, 2)) $($near.Text)" }
                }
            }
            'completed' { $done = $true }
        }
        Remove-Event -EventIdentifier $ev.EventIdentifier
    }
    if (-not $WaveFile) {
        $level = $engine.AudioLevel
        if ([math]::Abs($level - $lastLevel) -ge 4) { Say "LEVEL $level"; $lastLevel = $level }
    }
}
