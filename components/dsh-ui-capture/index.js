/**
 * Composer capture host half: local screen recording routes (ffmpeg gdigrab),
 * while the client half owns the header menu and composer attachment intake.
 */
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const WORKSPACE_PARENT = resolve(HERE, '..', '..', '..')
const DEFAULT_OUT_DIR = join(WORKSPACE_PARENT, 'default-workspace', 'captures', 'recordings')
const FFMPEG_CANDIDATES = [
  process.env.DSH_FFMPEG,
  join(WORKSPACE_PARENT, '视频生成工作区', 'tools', 'ffmpeg', 'ffmpeg.exe'),
  'ffmpeg',
].filter(Boolean)

let active = null
let lastRecording = null

function stamp() {
  const d = new Date()
  const p = (n, w = 2) => String(n).padStart(w, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}
function sendJson(res, status, body) {
  const data = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(data) })
  res.end(data)
}
function findFfmpeg() {
  for (const candidate of FFMPEG_CANDIDATES) {
    if (candidate === 'ffmpeg') return candidate
    if (existsSync(candidate)) return candidate
  }
  return 'ffmpeg'
}

export function apply(ctx, config) {
  const outDir = (config && typeof config.recordingsDir === 'string' && config.recordingsDir.trim())
    || process.env.DSH_CAPTURE_DIR
    || DEFAULT_OUT_DIR
  const web = ctx.get?.('webServer')
  if (!web || typeof web.register !== 'function') return
  const mount = (path, handler) => ctx.effect(() => web.register({ kind: 'exact', path, handler }))

  mount('/api/dsh-ui-capture/health', (req, res) => {
    const ff = findFfmpeg()
    sendJson(res, 200, { ok: true, ffmpeg: ff, recording: Boolean(active && !active.exited), dir: outDir })
  })

  mount('/api/dsh-ui-capture/record/status', (req, res) => {
    sendJson(res, 200, { ok: true, recording: Boolean(active && !active.exited), startedAt: active ? active.startedAt : 0, name: active ? basename(active.file) : '' })
  })

  mount('/api/dsh-ui-capture/record/start', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method not allowed' })
    if (active && !active.exited) return sendJson(res, 409, { ok: false, error: 'recording already in progress' })
    try { mkdirSync(outDir, { recursive: true }) } catch (error) { return sendJson(res, 500, { ok: false, error: 'cannot create recordings directory: ' + String(error?.message || error) }) }
    const file = join(outDir, `record-${stamp()}.mp4`)
    const ffmpeg = findFfmpeg()
    const args = [
      '-hide_banner', '-loglevel', 'error', '-f', 'gdigrab', '-framerate', '30', '-draw_mouse', '1',
      '-i', 'desktop', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', '-y', file,
    ]
    let child
    try {
      child = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
    } catch (error) {
      return sendJson(res, 500, { ok: false, error: 'ffmpeg start failed: ' + String(error?.message || error) })
    }
    const rec = { child, file, startedAt: Date.now(), stderr: '', exited: false }
    active = rec
    child.stderr?.setEncoding?.('utf8')
    child.stderr?.on('data', (chunk) => { rec.stderr = (rec.stderr + chunk).slice(-4000) })
    await new Promise((resolve) => {
      const done = () => resolve()
      child.once('spawn', done)
      child.once('error', (error) => { rec.stderr = 'spawn error: ' + String(error?.message || error); done() })
    })
    await new Promise((resolve) => setTimeout(resolve, 250))
    if (rec.exited || child.exitCode !== null) {
      const detail = rec.stderr.trim().split(/\r?\n/).slice(-2).join(' | ').slice(0, 400)
      active = null
      return sendJson(res, 500, { ok: false, error: 'ffmpeg exited during startup' + (detail ? ': ' + detail : '') })
    }
    child.once('exit', () => { rec.exited = true })
    if (!child.stdin || !child.stdin.writable) {
      try { child.kill() } catch {}
      active = null
      return sendJson(res, 500, { ok: false, error: 'ffmpeg stdin unavailable' })
    }
    sendJson(res, 200, { ok: true, recording: true, startedAt: rec.startedAt, name: basename(file), path: file })
  })

  mount('/api/dsh-ui-capture/record/stop', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method not allowed' })
    const rec = active
    if (!rec) return sendJson(res, 409, { ok: false, error: 'no recording in progress' })
    let exitResolve
    const exitPromise = new Promise((resolve) => { exitResolve = resolve })
    if (rec.exited) exitResolve()
    else rec.child.once('exit', () => exitResolve())
    try { rec.child.stdin.write('q\n') } catch {}
    const timer = setTimeout(() => { try { rec.child.kill() } catch {} }, 10000)
    await Promise.race([exitPromise, new Promise((resolve) => setTimeout(resolve, 12000))])
    clearTimeout(timer)
    try { rec.child.stdin.end() } catch {}
    active = null
    const size = existsSync(rec.file) ? statSync(rec.file).size : 0
    if (size <= 0) {
      const detail = rec.stderr.trim().split(/\r?\n/).slice(-2).join(' | ').slice(0, 400)
      return sendJson(res, 500, { ok: false, error: 'recording produced no file' + (detail ? ': ' + detail : '') })
    }
    lastRecording = rec.file
    sendJson(res, 200, { ok: true, path: rec.file, name: basename(rec.file), bytes: size, durationMs: Date.now() - rec.startedAt })
  })

  mount('/api/dsh-ui-capture/record/file', (req, res) => {
    if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'method not allowed' })
    const file = lastRecording && existsSync(lastRecording) ? lastRecording : null
    if (!file) return sendJson(res, 404, { ok: false, error: 'no recording saved yet' })
    let st
    try { st = statSync(file) } catch (error) { return sendJson(res, 404, { ok: false, error: 'recording unavailable' }) }
    res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': st.size, 'cache-control': 'no-store', 'content-disposition': `inline; filename="${basename(file)}"` })
    createReadStream(file).on('error', () => { try { res.destroy() } catch {} }).pipe(res)
  })

  ctx.effect(() => () => {
    if (active && !active.exited) { try { active.child.kill() } catch {} }
    active = null
  })
}
