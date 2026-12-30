// gh-route-proxy.mjs — 本地 CONNECT 代理，解决「github.com 时通时不通」
//
// 背景：这台机器解析到的 github.com 是 20.205.243.166（APAC 边缘），
// 实测经常 TCP 443 直接超时；而 20.200.245.247 / 140.82.x.x 等美国节点是通的。
// 单个 IP 也会抽风，所以这里做**多 IP 顺序重试**：一个连不上就换下一个，直到成功。
//
// 只改写 github.com 系域名的解析；api.github.com 等照常直连。
//
// 用法：node gh-route-proxy.mjs   ->  http://127.0.0.1:8899
//   git config --global http.proxy http://127.0.0.1:8899
//   $env:HTTPS_PROXY = 'http://127.0.0.1:8899'
import http from 'node:http'
import net from 'node:net'

const LISTEN = Number(process.env.PROXY_PORT ?? 8899)
const PIN_HOSTS = (
  process.env.PIN_HOSTS ??
  'github.com,www.github.com,codeload.github.com,gist.github.com,objects.githubusercontent.com,uploads.github.com'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

// 按实测延迟排序，逐个尝试
const IP_POOL = (
  process.env.IP_POOL ??
  '20.200.245.247,20.233.83.145,4.237.22.38,140.82.112.3,140.82.114.3,140.82.121.4,20.201.28.151'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const PER_IP_TIMEOUT_MS = Number(process.env.PER_IP_TIMEOUT_MS ?? 3500)

function log(msg) {
  console.log(`[${new Date().toTimeString().slice(0, 8)}] ${msg}`)
}

/** 依次尝试 IP 池，返回第一个连上的 socket */
function connectWithFallback(host, port, onDone) {
  let index = 0

  const attempt = () => {
    if (index >= IP_POOL.length) {
      onDone(null, `所有 IP 都连不上（${IP_POOL.length} 个）`)
      return
    }
    const ip = IP_POOL[index++]
    const socket = net.connect(port, ip)
    const timer = setTimeout(() => {
      socket.destroy()
      attempt()
    }, PER_IP_TIMEOUT_MS)

    socket.once('connect', () => {
      clearTimeout(timer)
      socket.removeAllListeners('error')
      onDone(socket, null, ip)
    })
    socket.once('error', (err) => {
      clearTimeout(timer)
      if (index >= IP_POOL.length) onDone(null, `${ip}: ${err.code ?? err.message}`)
      else attempt()
    })
  }

  attempt()
}

const server = http.createServer((req, res) => {
  // 普通 HTTP（非 CONNECT）请求
  let target
  try {
    target = new URL(req.url ?? '/')
  } catch {
    res.writeHead(400).end('bad request')
    return
  }
  const up = http.request(
    {
      host: target.hostname,
      port: target.port || 80,
      method: req.method,
      path: target.pathname + target.search,
      headers: req.headers,
    },
    (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers)
      r.pipe(res)
    },
  )
  up.on('error', () => res.destroy())
  req.pipe(up)
})

server.on('connect', (req, clientSocket, head) => {
  const [host, portRaw] = String(req.url ?? '').split(':')
  const port = Number(portRaw || 443)
  const pinned = PIN_HOSTS.includes(host)

  clientSocket.on('error', () => {})

  if (!pinned) {
    // 非 GitHub 域名：原样直连
    const upstream = net.connect(port, host, () => {
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head?.length) upstream.write(head)
      upstream.pipe(clientSocket)
      clientSocket.pipe(upstream)
      log(`CONNECT ${host}:${port}`)
    })
    upstream.on('error', (err) => {
      log(`CONNECT ${host}:${port} 失败: ${err.message}`)
      clientSocket.destroy()
    })
    return
  }

  connectWithFallback(host, port, (socket, err, ip) => {
    if (!socket) {
      log(`CONNECT ${host}:${port} 失败: ${err}`)
      try {
        clientSocket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n')
      } catch {}
      clientSocket.destroy()
      return
    }
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    if (head?.length) socket.write(head)
    socket.pipe(clientSocket)
    clientSocket.pipe(socket)
    socket.on('error', () => clientSocket.destroy())
    log(`CONNECT ${host}:${port} -> ${ip}`)
  })
})

server.listen(LISTEN, '127.0.0.1', () => {
  console.log(`[gh-route-proxy] http://127.0.0.1:${LISTEN}`)
  console.log(`[gh-route-proxy] 改写域名: ${PIN_HOSTS.join(', ')}`)
  console.log(`[gh-route-proxy] IP 池: ${IP_POOL.join(' -> ')}（每个 ${PER_IP_TIMEOUT_MS}ms 超时）`)
})
