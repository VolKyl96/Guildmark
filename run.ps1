#Requires -Version 5.1
# Guildmark control script for Windows. Keep this file UTF-8 *with BOM*:
# Windows PowerShell 5.1 would otherwise garble the Cyrillic shortcut name.
param(
    [Parameter(Position = 0)]
    [ValidateSet('play', 'quick', 'desktop', 'gallery', 'editor', 'shortcut', 'check', 'install', 'build', 'test', 'typecheck', 'help')]
    [string]$Command = 'help',
    [switch]$Rebuild
)

$ErrorActionPreference = 'Stop'
$MinNode = 22
$Root = $PSScriptRoot

function Invoke-Native {
    param([string]$File, [string[]]$Arguments)
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

function Assert-Toolchain {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        throw "Node.js $MinNode+ is required: https://nodejs.org"
    }
    $version = (& node --version).TrimStart('v')
    if ([int]($version.Split('.')[0]) -lt $MinNode) {
        throw "Node.js $MinNode+ is required, found $version."
    }
    if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
        throw "pnpm is required. Install it with: corepack enable (or: npm install -g pnpm)"
    }
}

function Install-Dependencies {
    Invoke-Native pnpm @('install')
    # pnpm may leave the marker untouched when already up to date.
    $marker = Join-Path $Root 'node_modules\.modules.yaml'
    if (Test-Path $marker) { (Get-Item $marker -Force).LastWriteTime = Get-Date }
}

function Update-Dependencies {
    $marker = Join-Path $Root 'node_modules\.modules.yaml'
    $lock = Join-Path $Root 'pnpm-lock.yaml'
    if (-not (Test-Path $marker) -or (Get-Item $marker -Force).LastWriteTime -lt (Get-Item $lock).LastWriteTime) {
        Install-Dependencies
    }
}

function Start-Game {
    param([string[]]$Flags)
    $arguments = @('scripts/play.mjs') + $Flags
    if ($Rebuild) { $arguments += '--rebuild' }
    Invoke-Native node $arguments
}

function New-DesktopShortcuts {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $shell = New-Object -ComObject WScript.Shell
    $links = @(
        @{ Name = 'Guildmark'; Target = 'Guildmark.cmd' },
        @{ Name = 'Guildmark (Швидкий старт)'; Target = 'Guildmark-Quick.cmd' }
    )
    foreach ($link in $links) {
        # WScript.Shell cannot save names outside the ANSI codepage: save as ASCII, then rename.
        $temporary = Join-Path $desktop ('guildmark-{0}.lnk' -f [guid]::NewGuid().ToString('N'))
        $shortcut = $shell.CreateShortcut($temporary)
        $shortcut.TargetPath = Join-Path $Root $link.Target
        $shortcut.WorkingDirectory = $Root
        $shortcut.Save()
        $final = Join-Path $desktop ($link.Name + '.lnk')
        Move-Item -LiteralPath $temporary -Destination $final -Force
        Write-Host "Created $final"
    }
}

function Show-Help {
    Write-Host @'
Guildmark control script

Usage: run.cmd <command> [-Rebuild]

  play       Start the game (the console is free once it is running)
  quick      Start straight into the latest chronicle, or a new one
  desktop    Start the game in the foreground with logs
  gallery    Open the UI state gallery (dev server)
  editor     Open the town editor (dev server)
  shortcut   Create desktop shortcuts
  check      Run typecheck, test and build
  install    Install dependencies
  build      Build all packages
  test       Run the tests
  typecheck  Type-check all packages
  help       Show this help

-Rebuild forces a full build for play, quick and desktop.
'@
}

try {
    Set-Location -LiteralPath $Root

    if ($Command -eq 'help') { Show-Help; exit 0 }
    if ($Command -eq 'shortcut') { New-DesktopShortcuts; exit 0 }

    Assert-Toolchain
    if ($Command -eq 'install') { Install-Dependencies; exit 0 }
    Update-Dependencies

    switch ($Command) {
        'play' { Start-Game @('--detached') }
        'quick' { Start-Game @('--detached', '--quick') }
        'desktop' { Start-Game @() }
        'check' {
            Invoke-Native pnpm @('typecheck')
            Invoke-Native pnpm @('test')
            Invoke-Native pnpm @('build')
        }
        default { Invoke-Native pnpm @($Command) }
    }
    exit 0
}
catch {
    Write-Host "Guildmark: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
