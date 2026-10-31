# Listens for "Hey Fyx" with Windows' own offline speech recognizer and prints WAKE each time it hears it.
# Nothing is recorded or sent anywhere: the recognizer runs on this computer and knows only these few phrases.
param([double]$MinConfidence = 0.8)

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
    $phrases = New-Object System.Speech.Recognition.Choices
    $phrases.Add([string[]]@('hey fyx', 'hey fix', 'hi fyx', 'okay fyx'))
    $builder = New-Object System.Speech.Recognition.GrammarBuilder
    $builder.Culture = $info.Culture
    $builder.Append($phrases)
    $engine.LoadGrammar((New-Object System.Speech.Recognition.Grammar($builder)))
    $engine.SetInputToDefaultAudioDevice()
} catch {
    [Console]::Out.WriteLine("ERROR $($_.Exception.Message)")
    exit 1
}

[Console]::Out.WriteLine('READY')
while ($true) {
    $result = $engine.Recognize([TimeSpan]::FromSeconds(30))
    if ($result -and $result.Confidence -ge $MinConfidence) {
        [Console]::Out.WriteLine("WAKE $([math]::Round($result.Confidence, 2))")
    }
}
