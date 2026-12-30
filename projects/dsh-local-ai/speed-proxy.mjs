// speed-proxy.mjs — LM Studio 前面的一层「测速代理」
//
// 用途：DSH（或任何客户端）把 baseURL 指向 http://127.0.0.1:1235/v1，
// 每次请求都会算出「首字延迟 / 输出 token / 生成耗时 / tok/s」，
// 打印到控制台、追加到 speed.log，并在 http://127.0.0.1:1235/speed 上实时列表。
//
// 无第三方依赖，Node 20+ 直接跑：node speed-proxy.mjs
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const LISTEN_PORT = Number(process.env.SPEED_PROXY_PORT ?? 1235)
const UPSTREAM_HOST = process.env.SPEED_PROXY_UPSTREAM_HOST ?? '127.0.0.1'
const UPSTREAM_PORT = Number(process.env.SPEED_PROXY_UPSTREAM_PORT ?? 1234)
const LOG_DIR = process.env.SPEED_PROXY_LOG_DIR ?? path.join(process.env.LOCALAPPDATA ?? '.', 'dsh-local-ai')
const LOG_FILE = path.join(LOG_DIR, 'speed.log')
const MAX_ROWS = 100

fs.mkdirSync(LOG_DIR, { recursive: true })

/** @type {Array<{at:string,model:string,tokens:number,genSec:number,tps:number,ttftSec:number,totalSec:number,stream:boolean}>} */
const rows = []

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function record(row) {
  rows.unshift(row)
  if (rows.length > MAX_ROWS) rows.length = MAX_ROWS
  const line =
    `[${row.at}] ${row.model.padEnd(22)} 输出 ${String(row.tokens).padStart(5)} tok` +
    ` / ${row.genSec.toFixed(2)}s = ${row.tps.toFixed(1)} tok/s` +
    `  (首字 ${row.ttftSec.toFixed(2)}s, 整轮 ${row.totalSec.toFixed(2)}s)`
  console.log(line)
  try {
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8')
  } catch {
    /* 日志写不进去不影响代理 */
  }
}

/** 极简 SSE 解析：一个 data: 事件里的 choices[0].delta 就算 1 个输出 token */
function countDeltas(text) {
  let n = 0
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (!line.startsWith('data:')) continue
    const payload = line.slice(5).trim()
    if (!payload || payload === '[DONE]') continue
    try {
      const obj = JSON.parse(payload)
      const choice = obj?.choices?.[0]
      if (!choice) continue
      const delta = choice.delta
      if (delta && (delta.content || delta.reasoning_content || delta.tool_calls)) n += 1
      else if (choice.message) n += 1
    } catch {
      /* 半截 JSON 或非 JSON，忽略 */
    }
  }
  return n
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(body)
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)

  if (req.method === 'GET' && (url.pathname === '/speed' || url.pathname === '/speed/')) {
    const body = renderPage()
    return send(res, 200, body, 'text/html; charset=utf-8')
  }
  if (req.method === 'GET' && url.pathname === '/speed.json') {
    return send(res, 200, JSON.stringify(rows, null, 2), 'application/json; charset=utf-8')
  }

  const startedAt = Date.now()
  const isChat = url.pathname.endsWith('/chat/completions')

  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    const body = Buffer.concat(chunks)
    let model = 'unknown'
    let wantStream = false
    if (isChat && body.length) {
      try {
        const parsed = JSON.parse(body.toString('utf8'))
        model = String(parsed.model ?? 'unknown')
        wantStream = parsed.stream === true
      } catch {
        /* 忽略 */
      }
    }

    const upstream = http.request(
      {
        host: UPSTREAM_HOST,
        port: UPSTREAM_PORT,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, host: `${UPSTREAM_HOST}:${UPSTREAM_PORT}` },
      },
      (upRes) => {
        const type = String(upRes.headers['content-type'] ?? '')
        const isSSE = type.includes('text/event-stream')

        // 先原样把响应头交给客户端，保持流式行为不变
        res.writeHead(upRes.statusCode ?? 502, upRes.headers)

        let firstTokenAt = 0
        let sseBuf = ''
        let tokens = 0
        const jsonChunks = []

        upRes.on('data', (chunk) => {
          res.write(chunk) // 立刻转发，不做任何缓冲
          if (!isChat) return
          if (isSSE) {
            sseBuf += chunk.toString('utf8')
            const lastNl = sseBuf.lastIndexOf('\n')
            if (lastNl >= 0) {
              const complete = sseBuf.slice(0, lastNl + 1)
              sseBuf = sseBuf.slice(lastNl + 1)
              const n = countDeltas(complete)
              if (n > 0 && !firstTokenAt) firstTokenAt = Date.now()
              tokens += n
            }
          } else {
            jsonChunks.push(chunk)
          }
        })

        upRes.on('end', () => {
          res.end()
          if (!isChat) return

          const totalSec = (Date.now() - startedAt) / 1000
          if (!isSSE) {
            let outTokens = 0
            let usagePrompt = 0
            try {
              const obj = JSON.parse(Buffer.concat(jsonChunks).toString('utf8'))
              outTokens = Number(obj?.usage?.completion_tokens ?? 0) || 0
              usagePrompt = Number(obj?.usage?.prompt_tokens ?? 0) || 0
            } catch {
              /* 忽略 */
            }
            if (!outTokens) return
            record({
              at: stamp(),
              model,
              tokens: outTokens,
              genSec: totalSec,
              tps: totalSec > 0 ? outTokens / totalSec : 0,
              ttftSec: 0,
              totalSec,
              stream: false,
            })
            void usagePrompt
            return
          }

          if (!firstTokenAt || tokens === 0) return
          const genSec = (Date.now() - firstTokenAt) / 1000
          record({
            at: stamp(),
            model,
            tokens,
            genSec,
            tps: genSec > 0 ? tokens / genSec : 0,
            ttftSec: (firstTokenAt - startedAt) / 1000,
            totalSec,
            stream: true,
          })
        })

        upRes.on('error', () => res.end())
      },
    )

    upstream.on('error', (err) => {
      if (!res.headersSent) send(res, 502, `upstream error: ${err.message}`)
      else res.end()
    })

    if (body.length) upstream.write(body)
    upstream.end()
  })

  // 客户端提前断开（比如 DSH 取消生成）时，别把上游挂在半空
  res.on('close', () => {
    if (!res.writableEnded) res.end()
  })
})

function renderPage() {
  const rowsHtml = rows.length
    ? rows
        .map(
          (r) =>
            `<tr><td>${r.at}</td><td>${escapeHtml(r.model)}</td><td class="n">${r.tokens}</td>` +
            `<td class="n">${r.genSec.toFixed(2)}s</td><td class="n speed">${r.tps.toFixed(1)}</td>` +
            `<td class="n">${r.ttftSec.toFixed(2)}s</td><td class="n">${r.totalSec.toFixed(2)}s</td></tr>`,
        )
        .join('\n')
    : '<tr><td colspan="7" class="empty">还没有请求。在 DSH 里问一句就会出现在这里。</td></tr>'

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="refresh" content="2">
<title>本地模型输出速度</title>
<style>
  :root { color-scheme: dark }
  body { margin:0; padding:24px; font:14px/1.5 "Segoe UI",system-ui,sans-serif; background:#0f1115; color:#e6e6e6 }
  h1 { font-size:16px; margin:0 0 4px; font-weight:600 }
  .sub { color:#8b93a1; font-size:12px; margin-bottom:16px }
  table { border-collapse:collapse; width:100%; font-variant-numeric:tabular-nums }
  th,td { padding:6px 10px; text-align:left; border-bottom:1px solid #1e222a }
  th { color:#8b93a1; font-weight:500; font-size:12px }
  td.n { text-align:right }
  td.speed { color:#4ade80; font-weight:600 }
  tr:hover td { background:#151922 }
  .empty { color:#8b93a1; text-align:center; padding:24px }
</style></head>
<body>
  <h1>本地模型输出速度</h1>
  <div class="sub">最新在最上面 · 每 2 秒自动刷新 · 共 ${rows.length} 条（上限 ${MAX_ROWS}）· 上游 ${UPSTREAM_HOST}:${UPSTREAM_PORT}</div>
  <table>
    <thead><tr><th>时间</th><th>模型</th><th>输出</th><th>生成耗时</th><th>tok/s</th><th>首字</th><th>整轮</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body></html>`
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
}

server.listen(LISTEN_PORT, '127.0.0.1', () => {
  console.log(`[speed-proxy] http://127.0.0.1:${LISTEN_PORT}/v1  ->  http://${UPSTREAM_HOST}:${UPSTREAM_PORT}`)
  console.log(`[speed-proxy] 速度面板: http://127.0.0.1:${LISTEN_PORT}/speed   （日志 ${LOG_FILE}）`)
})
