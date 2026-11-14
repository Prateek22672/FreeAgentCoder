# Publishes a FreeAgentCoder package to Open VSX, the store Cursor, Windsurf, VSCodium, Kiro and Trae install from.
# The owner runs it, once per release, with the same .vsix that goes to the VS Code Marketplace.
#
# Once, before the first publish:
#   1. Sign in at https://open-vsx.org with GitHub, and sign the Eclipse publisher agreement (Settings, Profile).
#   2. Make an access token: https://open-vsx.org/user-settings/tokens
#   3. In this terminal only:  $env:OVSX_PAT = '<the token>'   (never written to a file, never pasted in a chat)
#   4. Claim the name:          .\scripts\publish-openvsx.ps1 -CreateNamespace
#
# Each release:                 .\scripts\publish-openvsx.ps1 -Vsix .\freeagentcoder-0.6.9.vsix
param(
    [string]$Vsix,
    [switch]$CreateNamespace
)
$ErrorActionPreference = 'Stop'
if (-not $env:OVSX_PAT) {
    Write-Host 'Set the Open VSX token first, in this terminal only: $env:OVSX_PAT = ''<token>''' -ForegroundColor Yellow
    exit 1
}
$publisher = (Get-Content (Join-Path $PSScriptRoot '..\package.json') -Raw | ConvertFrom-Json).publisher
if ($CreateNamespace) {
    npx --yes ovsx create-namespace $publisher -p $env:OVSX_PAT
    exit $LASTEXITCODE
}
if (-not $Vsix -or -not (Test-Path $Vsix)) {
    Write-Host 'Give the package to publish: -Vsix .\freeagentcoder-<version>.vsix' -ForegroundColor Yellow
    exit 1
}
# Open VSX needs the editor floor the package says; Cursor hides an extension that needs a newer VS Code than its own.
npx --yes ovsx publish $Vsix -p $env:OVSX_PAT
exit $LASTEXITCODE
