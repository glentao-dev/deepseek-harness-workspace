# 在命令行里问本地模型一句话（profile: local-cli，无 GUI，输出直接回到终端）
# 用法：powershell -ExecutionPolicy Bypass -File ask-local.ps1 "你的一句话问题"

param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Question)

$Dsh = 'C:\Users\taole\AppData\Local\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
$ProxyPort = 1235

Get-ChildItem env: | Where-Object { $_.Name -like 'DSH_*' } | ForEach-Object {
    Remove-Item ("env:" + $_.Name) -ErrorAction SilentlyContinue
}
$env:LMSTUDIO_API_KEY = 'lm-studio'

# 测速代理没起来就先把它拉起来（DSH 的 baseURL 指着 1235）
$proxyAlive = Get-NetTCPConnection -LocalPort $ProxyPort -State Listen -ErrorAction SilentlyContinue
if (-not $proxyAlive) {
    $proxyScript = Join-Path $PSScriptRoot 'speed-proxy.mjs'
    if (Test-Path $proxyScript) {
        $stateDir = Join-Path $env:LOCALAPPDATA 'dsh-local-ai'
        Start-Process -FilePath 'node' -ArgumentList @("`"$proxyScript`"") -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $stateDir 'speed-proxy.out') `
            -RedirectStandardError (Join-Path $stateDir 'speed-proxy.err')
        Start-Sleep -Seconds 2
    }
}

$q = if ($Question) { ($Question -join ' ') } else { Read-Host '问点什么' }
if ([string]::IsNullOrWhiteSpace($q)) { return }

& $Dsh --profile local-cli $q

Write-Host ""
Write-Host "本次输出速度：http://127.0.0.1:$ProxyPort/speed" -ForegroundColor DarkGray
