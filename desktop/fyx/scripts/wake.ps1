# Listens for "Hey Fyx" with Windows' own offline speech recognizer. Prints, one per line:
#   READY                      listening
#   LEVEL <0-100>              how loud the microphone is, when it changes (for the check in Settings)
#   WAKE <confidence> <text>   heard it, sure enough
#   MISS <confidence> <text>   heard something like it, not sure enough
#   ERROR <message>
# Nothing is recorded or sent anywhere: the recognizer runs on this computer.
#
# Why it is built this way (5 Dec: a real user's Fyx woke during phone calls and when people nearby talked). A recognizer
# given only the wake phrase fits almost any speech to it: "Hey Felix, how was the trip?" came out as "hey fyx" at 93%.
# So the phrase competes with an "anything else" grammar and with the words people say that sound like it ("hey folks",
# "they fixed", "hey Siri"), and it wakes only when the phrase itself wins, alone, with each of its two words clear.
# Measured with test/wake-check.js: 0 false wakes in 222 non-wake lines (was 18 at a bar of 0.6, 45 at 0.3).
param([double]$MinConfidence = 0.6, [string]$WaveFile = '', [switch]$Debug)

# No bar below this, whatever a setup saved: under it, everyday talk woke Fyx. lib/wakeGuard.js holds the same floor.
$Floor = 0.6
# Each word of the phrase must be at least this sure on its own, so a clear "hey" cannot carry a mumbled second word.
# From the measurements: the false ones had a weakest word of 0.17-0.21, the real ones 0.33 and up.
$WordFloor = 0.3
if ($MinConfidence -lt $Floor) { $MinConfidence = $Floor }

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

    function Add-Grammar([string]$name, [string[]]$phrases) {
        $builder = New-Object System.Speech.Recognition.GrammarBuilder
        $builder.Culture = $info.Culture
        if ($phrases) {
            $choices = New-Object System.Speech.Recognition.Choices
            $choices.Add($phrases)
            $builder.Append($choices)
        } else {
            $builder.AppendWildcard()
        }
        $grammar = New-Object System.Speech.Recognition.Grammar($builder)
        $grammar.Name = $name
        $engine.LoadGrammar($grammar)
    }

    # "Fyx" is said "fix"; both spellings, so the recognizer's own guess at "fyx" counts too.
    Add-Grammar 'wake' @('hey fix', 'hey fyx')

    # What else people say that sounds like it. When one of these wins, it was not the phrase.
    # Not "hey fax": the recognizer hears a clear "Hey Fix" as it at 0.88, so it took real wakes (test/wake-check.js).
    Add-Grammar 'alike' @('hey folks', 'they fixed', 'a fix', 'fix it', 'hey felix', 'hey siri', 'hey google',
        'hey alexa', 'hi fix', 'okay fix', 'hey there', 'hello')

    # Anything else anyone says (a wildcard, the recognizer's "garbage" model), so ordinary talk has somewhere to go other
    # than "Hey Fyx". Free dictation was tried too: it swallowed the real wakes as well.
    Add-Grammar 'other' @()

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

# The phrase itself, won by the wake grammar: "hey" then "fix" (or "fyx") and nothing more. Null when not.
function Get-Phrase($result) {
    if (-not $result -or -not $result.Grammar -or $result.Grammar.Name -ne 'wake') { return $null }
    $words = @($result.Words)
    if ($words.Count -ne 2 -or $words[0].Text -ne 'hey' -or $words[1].Text -notmatch '^(fix|fyx)$') { return $null }
    return $words
}

Say 'READY'
$lastLevel = -10
$done = $false
while (-not $done) {
    # Not $event: PowerShell keeps that name for its own event handlers.
    $ev = Wait-Event -Timeout 0.2
    if ($ev) {
        $result = $ev.SourceEventArgs.Result
        if ($Debug -and $result) {
            $each = ($result.Words | ForEach-Object { "$($_.Text)=$([math]::Round($_.Confidence, 2))" }) -join ' '
            Say "DEBUG $($ev.SourceIdentifier) $($result.Grammar.Name) $([math]::Round($result.Confidence, 2)) [$each]"
        }
        switch ($ev.SourceIdentifier) {
            'heard' {
                $words = Get-Phrase $result
                if ($words) {
                    $c = [math]::Round($result.Confidence, 2)
                    $weakest = ($words[0..1] | Measure-Object -Property Confidence -Minimum).Minimum
                    if ($result.Confidence -ge $MinConfidence -and $weakest -ge $WordFloor) { Say "WAKE $c $($result.Text)" } else { Say "MISS $c $($result.Text)" }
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
