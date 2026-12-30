# Measure decode + prefill speed of the currently loaded LM Studio model.
# Usage: powershell -File bench-model.ps1 -Model gemma-4-12b-it-qat
param(
  [string]$Model = 'gemma-4-12b-it-qat',
  [string]$Base = 'http://127.0.0.1:1234/v1'
)
$ErrorActionPreference = 'Stop'
$enc = [System.Text.Encoding]::UTF8

function Post($bodyObj) {
  $json = $bodyObj | ConvertTo-Json -Depth 6 -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $r = Invoke-WebRequest -Uri "$Base/chat/completions" -Method Post -Body $bytes `
        -ContentType 'application/json; charset=utf-8' -UseBasicParsing -TimeoutSec 600
  $sw.Stop()
  $o = $r.Content | ConvertFrom-Json
  [pscustomobject]@{
    secs      = [math]::Round($sw.Elapsed.TotalSeconds, 2)
    prompt    = $o.usage.prompt_tokens
    completion= $o.usage.completion_tokens
    text      = $o.choices[0].message.content
  }
}

# --- 1. warm-up / load ---
$null = Post @{ model = $Model; messages = @(@{ role = 'user'; content = 'hi' }); max_tokens = 8; temperature = 0; reasoning_effort = 'none' }

# --- 2. decode: ~300 tokens, open-ended generation ---
$d = Post @{
  model = $Model
  messages = @(@{ role = 'user'; content = 'List 60 different fruits, one per line, with a short English gloss. No preamble.' })
  max_tokens = 320; temperature = 0; reasoning_effort = 'none'
}
$decodeRate = if ($d.secs -gt 0) { [math]::Round($d.completion / $d.secs, 1) } else { 0 }

# --- 3. prefill: ~6k-token prompt, tiny answer ---
$filler = ('The quick brown fox jumps over the lazy dog while counting inventory rows. ' * 700)
$p = Post @{
  model = $Model
  messages = @(@{ role = 'user'; content = $filler + "`n`nReply with exactly: OK" })
  max_tokens = 6; temperature = 0; reasoning_effort = 'none'
}
$prefillRate = if ($p.secs -gt 0) { [math]::Round($p.prompt / $p.secs, 0) } else { 0 }

[pscustomobject]@{
  model         = $Model
  decode_tok_s  = $decodeRate
  decode_secs   = $d.secs
  decode_tokens = $d.completion
  prefill_tok_s = $prefillRate
  prefill_secs  = $p.secs
  prefill_tokens= $p.prompt
} | Format-List
