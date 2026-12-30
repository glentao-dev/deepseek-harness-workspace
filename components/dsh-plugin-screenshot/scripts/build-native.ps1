# DSH 截图器编译脚本（不需要 .NET SDK；用系统 .NET Framework 4.x 编译器）
# 产物：<repo>\bin\Shot.exe
[CmdletBinding()]
param(
    [string]$RuntimeDir = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319',
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$here = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$OutDir = Join-Path $here '..\bin'

$sources = @(
    (Join-Path $here '..\native\ShotOverlay.cs'),
    (Join-Path $here '..\native\Program.cs')
)
foreach ($s in $sources) { if (-not (Test-Path $s)) { throw "缺少源文件: $s" } }

# 2026-10-21 那次 dsh 自带 PowerShell 是 7.x，但 .NET Framework 编译器仍在 4.0.30319 目录
$csc = Join-Path $RuntimeDir 'csc.exe'
if (-not (Test-Path $csc)) {
    $alt = Get-ChildItem 'C:\Windows\Microsoft.NET\Framework*\v4.0.30319\csc.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($alt) { $csc = $alt.FullName } else { throw "找不到 csc.exe（.NET Framework 4.x 未安装？）" }
}

$OutDir = [System.IO.Path]::GetFullPath($OutDir)
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }
$exe = Join-Path $OutDir 'Shot.exe'

if ((Test-Path $exe) -and -not $Force) {
    $newer = ($sources | Where-Object { (Get-Item $_).LastWriteTime -gt (Get-Item $exe).LastWriteTime })
    if (-not $newer) { Write-Host "已是最新: $exe"; return $exe }
}

$tmp = Join-Path $env:TEMP ('dsh-shot-build-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp -Force | Out-Null
$bak = "$exe.bak"
try {
    if (Test-Path $exe) { Move-Item -LiteralPath $exe -Destination $bak -Force }

    $cscArgs = @(
        '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+',
        '/langversion:5', '/utf8output', '/warn:0',
        "/out:$exe",
        '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Drawing.dll',
        '/reference:System.Windows.Forms.dll', '/reference:System.Xml.dll'
    ) + $sources

    & $csc @cscArgs 2>&1 | ForEach-Object { Write-Host $_ }
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $exe)) {
        if (Test-Path $bak) { Move-Item -LiteralPath $bak -Destination $exe -Force }
        throw "编译失败（csc 退出码 $LASTEXITCODE）"
    }
    if (Test-Path $bak) { Remove-Item -LiteralPath $bak -Force -ErrorAction SilentlyContinue }
    Write-Host "编译成功: $exe ($([math]::Round((Get-Item $exe).Length / 1KB, 1)) KB)"
    return $exe
}
catch {
    if ((Test-Path $exe) -eq $false -and (Test-Path $bak)) { Move-Item -LiteralPath $bak -Destination $exe -Force }
    throw
}
finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
