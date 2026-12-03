#Requires -Version 5.1
# Guildmark task queue: runs .tasks/*.md briefs (written by the planner, e.g. Antigravity)
# one at a time through Claude Code, independent of the planner process.
#
# A brief joins the queue when it starts with front matter:
#   ---
#   status: pending        # pending | in_progress | done | failed
#   model: sonnet          # sonnet | opus (optional, default sonnet)
#   ---
# Briefs without front matter are ignored (legacy sprints).
#
#   .\scripts\run-tasks.ps1          run the queue until empty or a task fails
#   .\scripts\run-tasks.ps1 -List    show the queue and exit
#   .\scripts\run-tasks.ps1 -Once    run only the next task
param(
    [switch]$List,
    [switch]$Once,
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$TasksDir = Join-Path $Root '.tasks'
$LogDir = Join-Path $TasksDir 'logs'
$Claude = Join-Path $env:USERPROFILE '.local\bin\claude.exe'
# Two subscription profiles; the queue fails over to the next one when a 5-hour limit is hit.
$Profiles = @(
    @{ Name = 'default'; ConfigDir = $null },
    @{ Name = 'main'; ConfigDir = (Join-Path $env:USERPROFILE 'claude-main') }
)
# Matches e.g. "You've hit your limit" and "You've hit your weekly limit · resets 11am".
# Only the tail of the output is checked: the project itself talks about rate limits.
$LimitPattern = "hit your (\w+ )?limit|usage limit|limit reached|resets (at )?\d"

function Get-TaskMeta([string]$Path) {
    $text = [IO.File]::ReadAllText($Path)
    $m = [regex]::Match($text, '\A---\r?\n(?<fm>[\s\S]*?)\r?\n---')
    if (-not $m.Success) { return $null }
    $meta = @{ Path = $Path; Slug = [IO.Path]::GetFileNameWithoutExtension($Path); model = 'sonnet' }
    foreach ($line in $m.Groups['fm'].Value -split '\r?\n') {
        if ($line -match '^\s*([a-z_]+)\s*:\s*(.*?)\s*(#.*)?$') { $meta[$Matches[1]] = $Matches[2] }
    }
    if (-not $meta.ContainsKey('status')) { return $null }
    return $meta
}

function Set-TaskMeta([string]$Path, [string]$Key, [string]$Value) {
    $text = [IO.File]::ReadAllText($Path)
    $m = [regex]::Match($text, '\A---\r?\n(?<fm>[\s\S]*?)\r?\n---')
    $fm = $m.Groups['fm'].Value
    $line = "${Key}: $Value"
    if ($fm -match "(?m)^\s*${Key}\s*:.*$") { $fm = [regex]::Replace($fm, "(?m)^\s*${Key}\s*:.*$", $line) }
    else { $fm = "$fm`n$line" }
    $text = "---`n$fm`n---" + $text.Substring($m.Length)
    [IO.File]::WriteAllText($Path, $text, (New-Object Text.UTF8Encoding $false))
}

function Get-Queue {
    if (-not (Test-Path $TasksDir)) { return @() }
    $all = Get-ChildItem $TasksDir -Filter *.md | Sort-Object Name | ForEach-Object { Get-TaskMeta $_.FullName } | Where-Object { $_ }
    # An in_progress task means the last run died mid-task: resume it before new work.
    return @($all | Where-Object { $_.status -eq 'in_progress' }) + @($all | Where-Object { $_.status -eq 'pending' })
}

function Invoke-Git([string[]]$GitArgs) { (& git -C $Root @GitArgs) -join "`n" }

function Test-Gates {
    $gates = @('typecheck', 'test')
    if (-not $SkipBuild) { $gates += 'build' }
    foreach ($g in $gates) {
        Write-Host "  gate: pnpm $g"
        Push-Location $Root
        try { & pnpm $g *> (Join-Path $LogDir "gate-$g.log") } finally { Pop-Location }
        if ($LASTEXITCODE -ne 0) { return "pnpm $g failed (see .tasks/logs/gate-$g.log)" }
    }
    return $null
}

function Invoke-Claude($Task, $Prof, [string]$LogFile) {
    $brief = $Task.Path
    $prompt = "Work in $Root. Read CLAUDE.md, then the task brief $brief and execute only that task. " +
        "If git diff shows partial work, it is an interrupted earlier attempt at this same task: continue it, do not redo it. " +
        "Do not edit the front matter of the brief. Before committing: run pnpm typecheck, pnpm test and pnpm build until green, " +
        "then run the invariant-reviewer subagent on the diff and fix every finding. Commit all changes in one commit. " +
        "End your final message with exactly one line: RESULT: DONE or RESULT: FAILED followed by the reason."
    $argLine = "-p --permission-mode acceptEdits --allowedTools Read,Edit,Write,Glob,Grep,Bash,Agent --model $($Task.model) `"$prompt`""
    $oldDir = $env:CLAUDE_CONFIG_DIR
    try {
        if ($Prof.ConfigDir) { $env:CLAUDE_CONFIG_DIR = $Prof.ConfigDir } else { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }
        $p = Start-Process -FilePath $Claude -ArgumentList $argLine -WorkingDirectory $Root -NoNewWindow -Wait -PassThru `
            -RedirectStandardOutput $LogFile -RedirectStandardError "$LogFile.err"
    } finally {
        if ($null -ne $oldDir) { $env:CLAUDE_CONFIG_DIR = $oldDir } else { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }
    }
    $out = (Get-Content $LogFile -Raw -ErrorAction SilentlyContinue) + (Get-Content "$LogFile.err" -Raw -ErrorAction SilentlyContinue)
    return @{ ExitCode = $p.ExitCode; Output = "$out" }
}

function Invoke-Task($Task) {
    Write-Host "== $($Task.Slug) [$($Task.model)]"
    if ($Task.status -ne 'in_progress' -and (Invoke-Git @('status', '--porcelain'))) {
        throw "Working tree is not clean. Commit or stash your own changes first."
    }
    $startHead = Invoke-Git @('rev-parse', 'HEAD')
    Set-TaskMeta $Task.Path 'status' 'in_progress'
    New-Item -ItemType Directory -Force $LogDir | Out-Null

    $result = $null
    foreach ($prof in $Profiles) {
        $log = Join-Path $LogDir "$($Task.Slug).$($prof.Name).log"
        Write-Host "  claude ($($prof.Name) profile) -> .tasks/logs/$(Split-Path $log -Leaf)"
        $result = Invoke-Claude $Task $prof $log
        $tail = $result.Output.Substring([Math]::Max(0, $result.Output.Length - 400))
        $limited = $result.ExitCode -ne 0 -and $tail -match $LimitPattern
        if (-not $limited) { break }
        Write-Host "  $($prof.Name) profile hit its usage limit, trying the next one"
        $result = $null
    }
    if (-not $result) {
        # Every profile is limited: leave the task resumable and stop the queue.
        Write-Host "All Claude profiles are at their limit. Re-run later; the task resumes where it stopped."
        exit 2
    }

    # Verify independently instead of trusting the model's own report.
    $reason = $null
    if ($result.Output -match 'RESULT:\s*FAILED\s*(.*)') { $reason = "claude: $($Matches[1].Trim())" }
    elseif ($result.ExitCode -ne 0) { $reason = "claude exited with code $($result.ExitCode)" }
    elseif ((Invoke-Git @('rev-parse', 'HEAD')) -eq $startHead) { $reason = 'no commit was made' }
    elseif (Invoke-Git @('status', '--porcelain')) { $reason = 'uncommitted changes left behind' }
    else { $reason = Test-Gates }

    if ($reason) {
        Set-TaskMeta $Task.Path 'status' 'failed'
        Set-TaskMeta $Task.Path 'result' $reason
        Write-Host "  FAILED: $reason" -ForegroundColor Red
        return $false
    }
    $head = Invoke-Git @('rev-parse', '--short', 'HEAD')
    Set-TaskMeta $Task.Path 'status' 'done'
    Set-TaskMeta $Task.Path 'result' "commit $head"
    Write-Host "  done: commit $head" -ForegroundColor Green
    return $true
}

$queue = Get-Queue
if ($List) {
    Get-ChildItem $TasksDir -Filter *.md -ErrorAction SilentlyContinue | Sort-Object Name |
        ForEach-Object { Get-TaskMeta $_.FullName } | Where-Object { $_ } |
        ForEach-Object { '{0,-12} {1,-7} {2}  {3}' -f $_.status, $_.model, $_.Slug, $_.result }
    exit 0
}
if (-not (Test-Path $Claude)) { throw "Claude Code not found at $Claude" }
if ($queue.Count -eq 0) { Write-Host 'Queue is empty.'; exit 0 }

foreach ($task in $queue) {
    if (-not (Invoke-Task $task)) { Write-Host 'Queue stopped: fix the failed task or set it back to pending.'; exit 1 }
    if ($Once) { break }
}
Write-Host 'Queue finished.'
