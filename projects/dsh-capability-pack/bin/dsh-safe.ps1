# DSH 安全启动（PowerShell 版）
# 用法：pwsh -File bin/dsh-safe.ps1 [-Exe "路径\DeepSeek Harness.exe"]
param([string]$Exe = "")
$ErrorActionPreference = "Stop"
$state = Join-Path $env:USERPROFILE ".dsh\state\capability-pack"
$flag = Join-Path $state "safe-mode.flag"

if (Test-Path $flag) {
  $env:DSH_SAFE_MODE = "1"
  Write-Host "[dsh-safe] 安全模式已开启，第三方插件将被跳过。" -ForegroundColor Yellow
  Write-Host "[dsh-safe] 恢复：node tools/doctor.mjs safe-mode off"
} else {
  Write-Host "[dsh-safe] 正常模式启动。"
}

if ([string]::IsNullOrWhiteSpace($Exe)) {
  $Exe = Join-Path $env:LOCALAPPDATA "Programs\DeepSeek Harness\DeepSeek Harness.exe"
}
if (-not (Test-Path $Exe)) {
  Write-Host "[dsh-safe] 找不到 DSH：$Exe" -ForegroundColor Red
  Write-Host '[dsh-safe] 用法：pwsh -File bin/dsh-safe.ps1 -Exe "路径\DeepSeek Harness.exe"'
  exit 1
}

Start-Process -FilePath $Exe
