# Tries a FreeAgentCoder package the way a user gets it, in a VS Code of its own (never your own setup):
#   new user:     .\scripts\try-install.ps1
#   an update:    .\scripts\try-install.ps1 -From .\freeagentcoder-0.6.8-published.vsix
# It installs -From first (when given), opens the window so that version starts once, then installs this version on
# top, as the Marketplace would, and opens it again: the What's new card, the first screen and one task are what to
# look at. Before each release (to-do 5 for 0.6.9).
param(
    [string]$Vsix = '',
    [string]$From = '',
    [string]$Folder = ''
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Vsix) {
    $version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
    $Vsix = Join-Path $root "freeagentcoder-$version.vsix"
}
if (-not (Test-Path $Vsix)) { throw "No package at ${Vsix}: build it first (npm run vsix)." }
$code = (Get-Command code -ErrorAction SilentlyContinue).Source
if (-not $code) { throw 'The code command is not on PATH (VS Code: Shell Command: Install code command).' }

# A fresh VS Code: its own settings, state and extensions, removed by nothing (look at it as long as you like).
$base = Join-Path ([IO.Path]::GetTempPath()) ("fac-try-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$userData = Join-Path $base 'user'
$extensions = Join-Path $base 'extensions'
New-Item -ItemType Directory -Force $userData, $extensions | Out-Null
$open = @('--user-data-dir', $userData, '--extensions-dir', $extensions, '--new-window')
if ($Folder) { $open += $Folder }

if ($From) {
    if (-not (Test-Path $From)) { throw "No package at $From." }
    & $code --user-data-dir $userData --extensions-dir $extensions --install-extension $From --force | Out-Null
    Write-Host "Installed $(Split-Path -Leaf $From). A window opens with it: let it start (open the FreeAgentCoder panel once), close the window, then press Enter here."
    & $code @open
    [void](Read-Host)
}
& $code --user-data-dir $userData --extensions-dir $extensions --install-extension $Vsix --force | Out-Null
$installed = & $code --user-data-dir $userData --extensions-dir $extensions --list-extensions --show-versions | Select-String 'freeagentcoder'
Write-Host "Now: $installed. Opening it in a clean VS Code ($base)."
& $code @open
