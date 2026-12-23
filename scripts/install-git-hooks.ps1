$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$hooksSource = Join-Path $repoRoot "scripts/hooks"
$hooksTarget = Join-Path $repoRoot ".git/hooks"

if (-not (Test-Path -LiteralPath $hooksTarget)) {
    throw "Not a Git repository: $repoRoot"
}

foreach ($hook in @("pre-commit", "pre-push")) {
    $source = Join-Path $hooksSource $hook
    $target = Join-Path $hooksTarget $hook
    Copy-Item -LiteralPath $source -Destination $target -Force
    Write-Host "Installed $hook -> $target"
}

