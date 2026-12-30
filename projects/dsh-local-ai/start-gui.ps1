# 启动 DSH 本地模型 GUI（profile: local，端口 9611，模型 gemma-4-12b-it-qat @ LM Studio）
# 用法：双击 启动本地GUI.cmd，或 powershell -ExecutionPolicy Bypass -File start-gui.ps1

$ErrorActionPreference = 'Continue'

$Port        = 9611
$Dsh         = 'C:\Users\taole\AppData\Local\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
$LmStudioExe = 'C:\Program Files\AMD\AI_Bundle\LMStudio\LM Studio.exe'
$StateDir    = Join-Path $env:LOCALAPPDATA 'dsh-local-ai'
$UrlFile     = Join-Path $StateDir 'gui-url.txt'
$LogFile     = Join-Path $StateDir 'gui.log'

New-Item -ItemType Directory -Path $StateDir -Force | Out-Null

# 1) 清掉当前 shell 继承的 DSH_* 变量，否则会串到别的 profile
Get-ChildItem env: | Where-Object { $_.Name -like 'DSH_*' } | ForEach-Object {
    Remove-Item ("env:" + $_.Name) -ErrorAction SilentlyContinue
}
$env:LMSTUDIO_API_KEY = 'lm-studio'

# 2) 端口已经在跑就直接复用
$listening = $false
try {
    $listening = [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
} catch { }

if ($listening) {
    $url = $null
    if (Test-Path $UrlFile) { $url = (Get-Content $UrlFile -Raw).Trim() }
    if ($url) {
        Write-Host "[i] 本地 GUI 已在运行：$url" -ForegroundColor Yellow
        Start-Process $url
        return
    }
    Write-Host "[!] 端口 $Port 被其他进程占用，换个端口请改脚本里的 `$Port" -ForegroundColor Red
    return
}

# 3) 确认 LM Studio 的 OpenAI 服务在线；不在就拉起 LM Studio 并等它起来
function Test-LmStudio {
    try {
        $r = Invoke-WebRequest -Uri 'http://127.0.0.1:1234/v1/models' -UseBasicParsing -TimeoutSec 4
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

if (-not (Test-LmStudio)) {
    Write-Host "[i] LM Studio 服务未就绪，正在启动 ..." -ForegroundColor Yellow
    if (Test-Path $LmStudioExe) { Start-Process $LmStudioExe -ArgumentList '--run-as-service' | Out-Null }
    $deadline = (Get-Date).AddSeconds(120)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 3
        if (Test-LmStudio) { break }
    }
    if (-not (Test-LmStudio)) {
        Write-Host "[x] LM Studio 服务 2 分钟内没起来，请手动打开 LM Studio 后重试。" -ForegroundColor Red
        return
    }
}
Write-Host "[ok] LM Studio 服务在线：http://127.0.0.1:1234/v1" -ForegroundColor Green

# 3.5) 测速代理：1235 -> 1234。DSH 的 baseURL 指向它，每次输出速度都记在 /speed
$ProxyPort = 1235
$proxyAlive = Get-NetTCPConnection -LocalPort $ProxyPort -State Listen -ErrorAction SilentlyContinue
if (-not $proxyAlive) {
    $proxyScript = Join-Path $PSScriptRoot 'speed-proxy.mjs'
    if (Test-Path $proxyScript) {
        Start-Process -FilePath 'node' -ArgumentList @("`"$proxyScript`"") -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $stateDir 'speed-proxy.out') `
            -RedirectStandardError (Join-Path $stateDir 'speed-proxy.err')
        Start-Sleep -Seconds 2
        $proxyAlive = Get-NetTCPConnection -LocalPort $ProxyPort -State Listen -ErrorAction SilentlyContinue
    }
}
if ($proxyAlive) {
    Write-Host "[ok] 测速代理在线：http://127.0.0.1:$ProxyPort/speed （每次输出速度都在这里）" -ForegroundColor Green
} else {
    Write-Host "[!] 测速代理没起来，本地模型会连不上（DSH 的 baseURL 指着 1235）。" -ForegroundColor Yellow
}

# 4) 后台启动 dsh web，并从日志里抓带 token 的 URL
if (Test-Path $LogFile) { Remove-Item $LogFile -Force -ErrorAction SilentlyContinue }

$proc = Start-Process -FilePath 'cmd.exe' `
    -ArgumentList "/c `"`"$Dsh`" --profile local --port $Port --no-open > `"$LogFile`" 2>&1`"" `
    -WindowStyle Minimized -PassThru

$url = $null
$deadline = (Get-Date).AddSeconds(90)
while ((Get-Date) -lt $deadline -and -not $url) {
    Start-Sleep -Seconds 1
    if (Test-Path $LogFile) {
        $txt = Get-Content $LogFile -Raw -ErrorAction SilentlyContinue
        if ($txt -match '(http://127\.0\.0\.1:' + $Port + '/\?token=[A-Za-z0-9_\-]+)') {
            $url = $Matches[1]
        }
    }
}

if (-not $url) {
    Write-Host "[x] 没拿到 GUI 地址，日志在 $LogFile" -ForegroundColor Red
    Get-Content $LogFile -Raw -ErrorAction SilentlyContinue
    return
}

Set-Content -Path $UrlFile -Value $url -Encoding ASCII
Write-Host "[ok] 本地 GUI 已启动：$url" -ForegroundColor Green
Write-Host "     模型 gemma-4-12b-it-qat，窗口 64k / 单次输出上限 16k，首次提问会自动装进显存（约 5-10 秒）。" -ForegroundColor DarkGray
Start-Process $url
