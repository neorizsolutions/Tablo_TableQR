# Offline narration using the installed Windows voice. No cloud service or account required.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$videoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../output/website-media/video'))
New-Item -ItemType Directory -Force -Path $videoRoot | Out-Null
$videoScenes = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'website-video-scenes.json') -Raw | ConvertFrom-Json
$speechSynth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $speechSynth.Rate = 0
    $sceneIndex = 0
    foreach ($scene in $videoScenes) {
        $speechSynth.SetOutputToWaveFile((Join-Path $videoRoot "narration-$sceneIndex.wav"))
        $speechSynth.Speak($scene.narration)
        $speechSynth.SetOutputToNull()
        $sceneIndex++
    }
} finally { $speechSynth.Dispose() }
Write-Output "Rendered $sceneIndex narration tracks to $videoRoot"
