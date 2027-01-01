param(
    [Parameter(Mandatory=$true)][string]$Path,
    [string]$Printer = '',
    [int]$Copies = 1,
    [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
try {
    $full = (Resolve-Path -LiteralPath $Path -ErrorAction Stop).Path
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { throw "Not a file: $full" }
    if (-not $Printer) {
        $Printer = (Get-CimInstance Win32_Printer | Where-Object { $_.Default -eq $true } | Select-Object -First 1 -ExpandProperty Name)
    }
    if (-not $Printer) { throw 'No default printer available' }
    $p = Get-Printer -Name $Printer -ErrorAction Stop
    if ($p.PrinterStatus -ne 'Normal') { throw "Printer status is $($p.PrinterStatus), not Normal" }
    if ($Copies -lt 1) { $Copies = 1 }
    if ($Copies -gt 20) { $Copies = 20 }
    $ext = [IO.Path]::GetExtension($full).ToLowerInvariant()
    $known = @('.txt','.md','.csv','.log','.pdf','.docx','.doc','.xlsx','.xls','.pptx','.ppt','.png','.jpg','.jpeg','.bmp')
    if ($known -notcontains $ext) { throw "Unsupported file type: $ext" }
    if ($DryRun) {
        [pscustomobject]@{ ok = $true; dry_run = $true; path = $full; printer = $Printer; copies = $Copies; ext = $ext } | ConvertTo-Json -Compress
        exit 0
    }
    for ($i = 0; $i -lt $Copies; $i++) {
        switch -Regex ($ext) {
            '^\.(txt|md|csv|log)$' {
                Get-Content -LiteralPath $full -Encoding UTF8 | Out-Printer -Name $Printer
            }
            '^\.(png|jpg|jpeg|bmp)$' {
                Start-Process -FilePath 'mspaint.exe' -ArgumentList @('/pt', ('"' + $full + '"'), ('"' + $Printer + '"')) -Wait -ErrorAction Stop
            }
            default {
                Start-Process -FilePath $full -Verb Print -Wait -ErrorAction Stop
            }
        }
    }
    Write-Output ("QUEUED -> {0} | copies={1} | {2}" -f $Printer, $Copies, $full)
    exit 0
} catch {
    [Console]::Error.WriteLine('PRINT_FAILED: ' + $_.Exception.Message)
    exit 1
}
