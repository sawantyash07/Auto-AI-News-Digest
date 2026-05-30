$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$taskName = "DailyAINewsDigest"
$runnerPath = Join-Path $projectRoot "scripts\\run-daily.ps1"
$taskDescription = "Runs the daily AI news digest and emails the PDF report."

$action = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$runnerPath`""

$trigger = New-ScheduledTaskTrigger -Daily -At 8:00AM

$settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries

try {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue | Out-Null
} catch {
  # Ignore cleanup failure if the task was not present.
}

Register-ScheduledTask `
  -TaskName $taskName `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description $taskDescription `
  -User $env:USERNAME `
  -Force | Out-Null

Write-Host "Scheduled task '$taskName' created for 08:00 daily."
