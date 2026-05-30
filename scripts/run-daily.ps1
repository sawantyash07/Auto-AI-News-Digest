$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$nodePath = (Get-Command node).Source
$scriptPath = Join-Path $projectRoot "src\\index.js"
$logDir = Join-Path $projectRoot "logs"
$logPath = Join-Path $logDir "scheduled.log"

if (-not (Test-Path $logDir)) {
  New-Item -ItemType Directory -Path $logDir | Out-Null
}

Push-Location $projectRoot
try {
  $stdoutPath = Join-Path $logDir "scheduled.stdout.log"
  $stderrPath = Join-Path $logDir "scheduled.stderr.log"

  if (Test-Path $stdoutPath) {
    Remove-Item -LiteralPath $stdoutPath -Force
  }

  if (Test-Path $stderrPath) {
    Remove-Item -LiteralPath $stderrPath -Force
  }

  $process = Start-Process `
    -FilePath $nodePath `
    -ArgumentList "`"$scriptPath`"" `
    -WorkingDirectory $projectRoot `
    -RedirectStandardOutput $stdoutPath `
    -RedirectStandardError $stderrPath `
    -Wait `
    -PassThru `
    -NoNewWindow

  if (Test-Path $stdoutPath) {
    Get-Content -LiteralPath $stdoutPath | Out-File -FilePath $logPath -Append -Encoding utf8
  }

  if (Test-Path $stderrPath) {
    Get-Content -LiteralPath $stderrPath | Out-File -FilePath $logPath -Append -Encoding utf8
  }

  if ($process.ExitCode -ne 0) {
    throw "Daily digest runner exited with code $($process.ExitCode)."
  }
} finally {
  Pop-Location
}
