/**
 * Composer capture: a screenshot button beside the composer toolbar, and a
 * window-wide file drop that feeds the draft when the shipped attachment rail
 * is not present on this page.
 *
 * The draft intake reuses the composer's own paste handling: a synthetic
 * `paste` event carrying a DataTransfer reaches the Lexical editor, whose
 * PASTE_COMMAND handler routes the files through the composer's attachment
 * policy (permissions, limits, upload) exactly like a real paste.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-ui-capture',
  factory(require) {
    const React = require('react')
    let ReactDOM = null
    try { ReactDOM = require('react-dom') } catch (error) { /* optional */ }
    const h = React.createElement

    const NS = 'uiCapture'

    const EN = {
      'capture.label': 'Screenshot into the draft',
      'capture.altHint': 'Alt-click to paste an image from the clipboard',
      'capture.busy': 'Capturing…',
      'capture.copied': 'Screenshot copied — press Ctrl+V in the input box',
      'capture.failed': 'Screen capture failed. Use Win+Shift+S, then Ctrl+V in the input box.',
      'capture.noEditor': 'Open a conversation first',
      'drop.title': 'Drop to add files',
      'drop.desc': 'Files and images go straight into the draft',
      'menu.label': 'Screenshot / Rec',
      'menu.screenshot': 'Screenshot',
      'menu.screenshotHint': 'Drag a region · Enter to confirm · Esc to cancel',
      'menu.record': 'Record video',
      'menu.recordHint': 'Record the screen · click again to stop',
      'menu.stop': 'Stop recording',
      'shot.placed': 'Screenshot inserted into the draft',
      'shot.copied': 'Screenshot is on the clipboard — press Ctrl+V in the input box',
      'shot.failed': 'Screenshot cancelled or failed',
      'record.started': 'Recording started',
      'record.stopped': 'Recording saved: {name}',
      'record.placed': 'Recording inserted into the draft',
      'record.failed': 'Recording failed',
      'record.timerLabel': 'Recording',
      'record.stop': 'Stop',
    }

    const ZH = {
      'capture.label': '截图到输入框',
      'capture.altHint': '按住 Alt 点击：从剪贴板取图',
      'capture.busy': '正在截图…',
      'capture.copied': '截图已复制，请在输入框按 Ctrl+V 粘贴',
      'capture.failed': '截图失败：可用 Win+Shift+S 截图后按 Ctrl+V 粘贴',
      'capture.noEditor': '请先打开一个会话',
      'drop.title': '松开即可添加文件',
      'drop.desc': '文件与图片会直接放进输入框草稿',
      'menu.label': '截图 / 录屏',
      'menu.screenshot': '截图',
      'menu.screenshotHint': '拖拽框选 · Enter 确认 · Esc 取消',
      'menu.record': '录视频',
      'menu.recordHint': '全屏录制 · 再次点击停止',
      'menu.stop': '停止录制',
      'shot.placed': '截图已插入输入框',
      'shot.copied': '截图已复制，请在输入框按 Ctrl+V 粘贴',
      'shot.failed': '截图已取消或失败',
      'record.started': '开始录制屏幕',
      'record.stopped': '录制完成：{name}',
      'record.placed': '录像已插入输入框',
      'record.failed': '录制失败',
      'record.timerLabel': '录制中',
      'record.stop': '停止',
    }

    const CSS = `
.dsh-ui-capture-btn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:none;background:transparent;color:var(--dsw-alias-label-tertiary,#8b8f96);border-radius:6px;cursor:pointer;transition:background .15s ease,color .15s ease}
.dsh-ui-capture-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#111)}
.dsh-ui-capture-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:1px}
.dsh-ui-capture-btn:disabled{cursor:progress;opacity:.65}
.dsh-ui-capture-btn[data-busy="true"] svg{animation:dsh-ui-capture-pulse 1.1s ease-in-out infinite}
@keyframes dsh-ui-capture-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.dsh-ui-capture-toast{position:fixed;z-index:2147483000;left:50%;bottom:112px;transform:translateX(-50%);max-width:min(560px,calc(100vw - 48px));padding:10px 16px;border-radius:10px;background:var(--dsw-alias-button-contrast-fill,#20242b);color:var(--dsw-alias-label-primary-inverted,#fff);box-shadow:0 8px 28px rgba(0,0,0,.28);font:var(--dsw-font-s-14,14px/1.5 system-ui,sans-serif);pointer-events:none}
.dsh-ui-capture-drop{position:fixed;z-index:2147482000;inset:0;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-mask-drop,rgba(0,0,0,.2));backdrop-filter:blur(8px);pointer-events:none;animation:dsh-ui-capture-fade .14s ease-out}
.dsh-ui-capture-drop-wrap{text-align:center;color:var(--dsw-alias-label-primary,#111);padding:0 40px}
.dsh-ui-capture-drop-title{font:var(--dsw-font-l-20,500 20px/1.4 system-ui,sans-serif)}
.dsh-ui-capture-drop-desc{margin-top:10px;font:var(--dsw-font-s-14,14px/1.5 system-ui,sans-serif);color:var(--dsw-alias-label-tertiary,#8b8f96)}
@keyframes dsh-ui-capture-fade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.dsh-ui-capture-btn[data-busy="true"] svg,.dsh-ui-capture-drop{animation:none}}
.dsh-ui-capture-header{position:relative;display:inline-flex;align-items:center}
.dsh-ui-capture-pill{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-secondary,rgba(0,0,0,.1));border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary,#111);font:var(--dsw-font-s-12,12px/1.4 system-ui,sans-serif);cursor:pointer;white-space:nowrap}
.dsh-ui-capture-pill:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.dsh-ui-capture-pill:disabled{opacity:.6;cursor:progress}
.dsh-ui-capture-pill[data-recording="true"]{color:#d93025;border-color:rgba(217,48,37,.35)}
.dsh-ui-capture-menu{position:fixed;z-index:2147483001;min-width:220px;padding:6px;border-radius:10px;background:var(--dsw-alias-bg-elevated,#fff);border:1px solid var(--dsw-alias-border-secondary,rgba(0,0,0,.1));box-shadow:0 10px 30px rgba(0,0,0,.18);font:13px/1.45 system-ui,sans-serif;color:var(--dsw-alias-label-primary,#111)}
.dsh-ui-capture-menuitem{display:flex;align-items:flex-start;gap:8px;width:100%;padding:8px 10px;border:none;border-radius:7px;background:transparent;color:inherit;text-align:left;cursor:pointer}
.dsh-ui-capture-menuitem:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.dsh-ui-capture-menuitem:disabled{opacity:.55;cursor:progress}
.dsh-ui-capture-hint{display:block;font-size:11px;opacity:.62;margin-top:2px}
.dsh-ui-capture-recordbar{position:fixed;z-index:2147483002;right:18px;bottom:18px;display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:10px;background:#1f232b;color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.3);font:13px/1.4 system-ui,sans-serif}
.dsh-ui-capture-dot{width:9px;height:9px;border-radius:50%;background:#f04438;animation:dsh-ui-capture-blink 1s ease-in-out infinite}
@keyframes dsh-ui-capture-blink{50%{opacity:.3}}
.dsh-ui-capture-stop{border:none;border-radius:6px;padding:5px 10px;background:#fff;color:#111;cursor:pointer;font:inherit}
`

    function pad2(value) {
      return value < 10 ? '0' + value : String(value)
    }

    function stamp() {
      const now = new Date()
      return (
        String(now.getFullYear()) +
        pad2(now.getMonth() + 1) +
        pad2(now.getDate()) +
        '-' +
        pad2(now.getHours()) +
        pad2(now.getMinutes()) +
        pad2(now.getSeconds())
      )
    }

    function installStyles() {
      const id = '@local/dsh-ui-capture/capture.css'
      const selector = 'style[data-plugin-css="' + id + '"]'
      if (document.querySelector(selector) !== null) return () => {}
      const tag = document.createElement('style')
      tag.dataset.plugin = '@local/dsh-ui-capture'
      tag.dataset.pluginCss = id
      tag.textContent = CSS
      document.head.appendChild(tag)
      return () => {
        if (tag.isConnected) tag.remove()
      }
    }

    function notify(text) {
      const box = document.createElement('div')
      box.className = 'dsh-ui-capture-toast'
      box.setAttribute('role', 'status')
      box.textContent = text
      document.body.appendChild(box)
      setTimeout(() => {
        if (box.isConnected) box.remove()
      }, 4200)
    }

    function composerCard() {
      const cards = document.querySelectorAll('[data-composer-card]')
      for (const card of cards) {
        if (card.querySelector('[contenteditable="true"]') !== null) return card
      }
      return null
    }

    function nodeCount() {
      const card = composerCard()
      return card === null ? 0 : card.querySelectorAll('*').length
    }

    function grew(before) {
      return new Promise((resolve) => {
        const started = Date.now()
        const tick = () => {
          if (nodeCount() > before) {
            resolve(true)
            return
          }
          if (Date.now() - started > 1200) {
            resolve(false)
            return
          }
          setTimeout(tick, 80)
        }
        setTimeout(tick, 80)
      })
    }

    function buildPasteEvent(transfer) {
      let event = null
      try {
        event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer })
      } catch (error) {
        event = null
      }
      if (event === null) {
        event = document.createEvent('Event')
        event.initEvent('paste', true, true)
      }
      const current = event.clipboardData
      const carried = current !== null && current !== undefined && current.items !== undefined && current.items.length === transfer.items.length
      if (carried !== true) {
        try {
          Object.defineProperty(event, 'clipboardData', { value: transfer, configurable: true })
        } catch (error) {
          /* the event keeps whatever it already carries */
        }
      }
      return event
    }

    async function deliverFiles(files) {
      const card = composerCard()
      if (card === null) return 'failed'
      const transfer = new DataTransfer()
      for (const file of files) transfer.items.add(file)

      const editor = card.querySelector('[contenteditable="true"]')
      if (editor !== null) {
        const before = nodeCount()
        try {
          editor.focus({ preventScroll: true })
        } catch (error) {
          /* focus is best effort */
        }
        editor.dispatchEvent(buildPasteEvent(transfer))
        if (await grew(before)) return 'ok'
      }

      const input = card.querySelector('input[type="file"]')
      if (input !== null && input.disabled !== true) {
        const before = nodeCount()
        try {
          input.files = transfer.files
        } catch (error) {
          return 'failed'
        }
        input.dispatchEvent(new Event('change', { bubbles: true }))
        if (await grew(before)) return 'ok'
      }

      return 'failed'
    }

    function extensionFor(type) {
      if (type === 'image/png') return 'png'
      if (type === 'image/jpeg') return 'jpg'
      if (type === 'image/gif') return 'gif'
      if (type === 'image/webp') return 'webp'
      return 'png'
    }

    async function grabScreen() {
      const media = navigator.mediaDevices
      if (media === undefined || media === null || typeof media.getDisplayMedia !== 'function') {
        throw new Error('display-capture-unsupported')
      }
      const stream = await media.getDisplayMedia({ video: { frameRate: 30 }, audio: false })
      try {
        const video = document.createElement('video')
        video.muted = true
        video.playsInline = true
        video.srcObject = stream
        await new Promise((resolve, reject) => {
          let settled = false
          const settle = (finish) => {
            if (settled) return
            settled = true
            finish()
          }
          video.onloadedmetadata = () => settle(resolve)
          video.oncanplay = () => settle(resolve)
          const playing = video.play()
          if (playing !== undefined && playing !== null && typeof playing.then === 'function') playing.then(() => settle(resolve), () => {})
          setTimeout(() => settle(() => reject(new Error('display-capture-timeout'))), 5000)
        })
        await new Promise((resolve) => setTimeout(resolve, 180))
        const width = video.videoWidth
        const height = video.videoHeight
        if (width === 0 || height === 0) throw new Error('display-capture-empty')
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (context === null) throw new Error('display-capture-canvas')
        context.drawImage(video, 0, 0, width, height)
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (blob === null) throw new Error('display-capture-encode')
        return { blob, name: 'screenshot-' + stamp() + '.png' }
      } finally {
        for (const track of stream.getTracks()) track.stop()
      }
    }

    async function grabClipboard() {
      const clipboard = navigator.clipboard
      if (clipboard === undefined || clipboard === null || typeof clipboard.read !== 'function') {
        throw new Error('clipboard-unsupported')
      }
      if (typeof ClipboardItem !== 'function') throw new Error('clipboard-unsupported')
      const entries = await clipboard.read()
      for (const entry of entries) {
        const type = entry.types.find((value) => value.indexOf('image/') === 0)
        if (type === undefined) continue
        const blob = await entry.getType(type)
        return { blob, name: 'clipboard-' + stamp() + '.' + extensionFor(type) }
      }
      throw new Error('clipboard-empty')
    }

    function createCapture(t) {
      return async function runCapture(altKey) {
        if (composerCard() === null) {
          notify(t('capture.noEditor'))
          return 'noEditor'
        }
        let shot = null
        const attempt = async (grab) => {
          if (shot !== null) return
          try {
            const captured = await grab()
            if (captured !== null && captured !== undefined) shot = captured
          } catch (error) {
            /* try the next source */
          }
        }
        if (altKey === true) {
          await attempt(grabClipboard)
          await attempt(grabScreen)
        } else {
          await attempt(grabScreen)
          await attempt(grabClipboard)
        }
        if (shot === null) {
          notify(t('capture.failed'))
          return 'failed'
        }
        const type = shot.blob.type === '' ? 'image/png' : shot.blob.type
        const file = new File([shot.blob], shot.name, { type })
        if ((await deliverFiles([file])) === 'ok') return 'placed'
        try {
          const clipboard = navigator.clipboard
          if (clipboard !== undefined && typeof clipboard.write === 'function' && typeof ClipboardItem === 'function') {
            await clipboard.write([new ClipboardItem({ [type]: shot.blob })])
            notify(t('capture.copied'))
            return 'copied'
          }
        } catch (error) {
          /* fall through to the failure hint */
        }
        notify(t('capture.failed'))
        return 'failed'
      }
    }

    function CameraIcon() {
      return h(
        'svg',
        {
          width: 14,
          height: 14,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          focusable: 'false',
        },
        h('path', {
          d: 'M3 8.5A2.5 2.5 0 0 1 5.5 6h1.2a1.6 1.6 0 0 0 1.3-.7l.6-.9A1.6 1.6 0 0 1 10 3.7h4a1.6 1.6 0 0 1 1.4.7l.6.9a1.6 1.6 0 0 0 1.3.7h1.2A2.5 2.5 0 0 1 21 8.5v8A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5z',
        }),
        h('circle', { cx: 12, cy: 12.4, r: 3.4 }),
      )
    }

    function CaptureButton(props) {
      const t = props.t
      const runCapture = props.runCapture
      const [busy, setBusy] = React.useState(false)
      const label = t('capture.label')
      const onClick = (event) => {
        if (busy) return
        setBusy(true)
        const altKey = event.altKey === true
        Promise.resolve()
          .then(() => runCapture(altKey))
          .catch(() => {})
          .then(() => setBusy(false))
      }
      return h(
        'button',
        {
          type: 'button',
          className: 'dsh-ui-capture-btn',
          'data-busy': busy ? 'true' : 'false',
          'aria-label': label,
          'aria-busy': busy,
          title: busy ? t('capture.busy') : label + '\n' + t('capture.altHint'),
          disabled: busy,
          onClick,
        },
        h(CameraIcon),
      )
    }

    function installDropListeners(t) {
      let overlay = null
      const hide = () => {
        if (overlay !== null) {
          overlay.remove()
          overlay = null
        }
      }
      const show = () => {
        if (overlay !== null) return
        overlay = document.createElement('div')
        overlay.className = 'dsh-ui-capture-drop'
        const wrap = document.createElement('div')
        wrap.className = 'dsh-ui-capture-drop-wrap'
        const title = document.createElement('div')
        title.className = 'dsh-ui-capture-drop-title'
        title.textContent = t('drop.title')
        const desc = document.createElement('div')
        desc.className = 'dsh-ui-capture-drop-desc'
        desc.textContent = t('drop.desc')
        wrap.appendChild(title)
        wrap.appendChild(desc)
        overlay.appendChild(wrap)
        document.body.appendChild(overlay)
      }
      const carriesFiles = (event) => {
        const transfer = event.dataTransfer
        if (transfer === null || transfer === undefined) return false
        const types = transfer.types
        if (types === null || types === undefined) return false
        const list = Array.from(types)
        if (list.indexOf('application/x-dsh-file') !== -1) return false
        return list.indexOf('Files') !== -1
      }
      /* The shipped attachment rail also listens on the document. A mounted rail
         is no proof that a given drop reached it, so this handler keeps the drop
         alive and only adds the files itself when the composer stayed unchanged
         a moment after the drop. */
      const shippedRail = () => document.querySelector('style[data-plugin-css*="dsh-client-ui-attachment"]') !== null
      const onDragOver = (event) => {
        if (carriesFiles(event) !== true) {
          hide()
          return
        }
        event.preventDefault()
        if (event.dataTransfer !== null && event.dataTransfer !== undefined) event.dataTransfer.dropEffect = 'copy'
        if (shippedRail() === true) hide()
        else show()
      }
      const onDragLeave = (event) => {
        if (carriesFiles(event) !== true) return
        const leftViewport = event.clientX <= 0 || event.clientY <= 0 || event.clientX >= window.innerWidth || event.clientY >= window.innerHeight
        if (leftViewport) hide()
      }
      const onDrop = async (event) => {
        hide()
        if (carriesFiles(event) !== true) return
        const transfer = event.dataTransfer
        const files = transfer === null || transfer === undefined ? [] : Array.from(transfer.files)
        if (files.length === 0) return
        const before = nodeCount()
        /* Keep the window from navigating to the dropped file even when the
           shipped rail is the one that turns out to add it. */
        event.preventDefault()
        await new Promise((resolve) => setTimeout(resolve, 350))
        if (nodeCount() > before) return
        await deliverFiles(files)
      }
      document.addEventListener('dragover', onDragOver)
      document.addEventListener('dragleave', onDragLeave)
      document.addEventListener('drop', onDrop)
      window.addEventListener('dragend', hide)
      window.addEventListener('blur', hide)
      return () => {
        document.removeEventListener('dragover', onDragOver)
        document.removeEventListener('dragleave', onDragLeave)
        document.removeEventListener('drop', onDrop)
        window.removeEventListener('dragend', hide)
        window.removeEventListener('blur', hide)
        hide()
      }
    }

    function RecordIcon() {
      return h(
        'svg',
        {
          width: 14,
          height: 14,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          focusable: 'false',
        },
        h('rect', { x: 3, y: 5, width: 13, height: 14, rx: 2 }),
        h('path', { d: 'M16 10l5-3v10l-5-3z' }),
      )
    }

    function formatElapsed(startedAt) {
      const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
      const p = (n) => String(n).padStart(2, '0')
      return p(Math.floor(seconds / 60)) + ':' + p(seconds % 60)
    }

    function createMediaController(t, notify) {
      let state = { recording: false, startedAt: 0, busy: false }
      const listeners = new Set()
      const emit = () => {
        for (const fn of Array.from(listeners)) {
          try { fn({ ...state }) } catch (error) { /* listener best effort */ }
        }
      }
      const set = (patch) => { state = { ...state, ...patch }; emit() }
      const subscribe = (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } }

      async function request(url, options) {
        let response
        try {
          response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...(options || {}) })
        } catch (error) {
          throw new Error(String((error && error.message) || error))
        }
        let data = null
        try { data = await response.json() } catch (error) { data = null }
        if (!response.ok || (data && data.ok === false)) {
          throw new Error(String((data && (data.error || data.message)) || ('HTTP ' + response.status)))
        }
        return data || {}
      }

      async function deliverFrom(url, name, fallbackType) {
        const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
        if (!response.ok) return 'failed'
        const blob = await response.blob()
        const type = blob.type || fallbackType
        return deliverFiles([new File([blob], name, { type })])
      }

      async function screenshot() {
        if (state.busy) return 'busy'
        set({ busy: true })
        try {
          const info = await request('/api/dsh-plugin-screenshot/capture?mode=region', { method: 'POST' })
          const placed = await deliverFrom(
            '/api/dsh-plugin-screenshot/last?ts=' + Date.now(),
            info.name || ('screenshot-' + stamp() + '.png'),
            'image/png',
          )
          notify(placed === 'ok' ? t('shot.placed') : t('shot.copied'))
          return placed
        } catch (error) {
          const message = String((error && error.message) || error)
          if (!/取消|cancel|Esc|关闭/i.test(message)) notify(t('shot.failed'))
          return 'failed'
        } finally {
          set({ busy: false })
        }
      }

      async function startRecord() {
        if (state.recording || state.busy) return
        set({ busy: true })
        try {
          const info = await request('/api/dsh-ui-capture/record/start', { method: 'POST' })
          set({ recording: true, startedAt: info.startedAt || Date.now(), busy: false })
          notify(t('record.started'))
        } catch (error) {
          set({ busy: false })
          notify(t('record.failed') + ': ' + String((error && error.message) || error).slice(0, 160))
        }
      }

      async function stopRecord() {
        if (!state.recording || state.busy) return
        set({ busy: true })
        try {
          const info = await request('/api/dsh-ui-capture/record/stop', { method: 'POST' })
          set({ recording: false, startedAt: 0 })
          let placed = 'failed'
          try {
            placed = await deliverFrom(
              '/api/dsh-ui-capture/record/file?ts=' + Date.now(),
              info.name || ('record-' + stamp() + '.mp4'),
              'video/mp4',
            )
          } catch (error) { placed = 'failed' }
          notify(t('record.stopped').replace('{name}', info.name || '') + (placed === 'ok' ? ' · ' + t('record.placed') : ''))
        } catch (error) {
          set({ recording: false, startedAt: 0 })
          notify(t('record.failed') + ': ' + String((error && error.message) || error).slice(0, 160))
        } finally {
          set({ busy: false })
        }
      }

      return {
        getState: () => ({ ...state }),
        subscribe,
        screenshot,
        startRecord,
        stopRecord,
      }
    }

    function CaptureMenu(props) {
      const t = props.t
      const media = props.media
      const [state, setState] = React.useState(media.getState())
      const [open, setOpen] = React.useState(false)
      const [, setTick] = React.useState(0)
      const buttonRef = React.useRef(null)
      const menuRef = React.useRef(null)

      React.useEffect(() => {
        const off = media.subscribe(setState)
        return () => { off() }
      }, [media])

      React.useEffect(() => {
        if (!state.recording) return undefined
        const timer = setInterval(() => setTick((value) => value + 1), 500)
        return () => clearInterval(timer)
      }, [state.recording])

      React.useEffect(() => {
        if (!open) return undefined
        const onDown = (event) => {
          const target = event.target
          if (menuRef.current && menuRef.current.contains(target)) return
          if (buttonRef.current && buttonRef.current.contains(target)) return
          setOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('mousedown', onDown, true)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [open])

      const label = state.recording
        ? formatElapsed(state.startedAt) + ' · ' + t('menu.stop')
        : t('menu.label')
      const choose = (fn) => {
        setOpen(false)
        Promise.resolve().then(fn).catch(() => {})
      }

      let menu = null
      if (open && buttonRef.current) {
        const rect = buttonRef.current.getBoundingClientRect()
        const width = 250
        const viewWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
        const left = Math.max(8, Math.min(viewWidth - width - 8, rect.right - width))
        const top = rect.bottom + 6
        const node = h(
          'div',
          {
            ref: menuRef,
            className: 'dsh-ui-capture-menu',
            role: 'menu',
            style: { position: 'fixed', left: left + 'px', top: top + 'px', width: width + 'px' },
          },
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-ui-capture-menuitem',
              role: 'menuitem',
              disabled: state.busy,
              onClick: () => choose(() => media.screenshot()),
            },
            h(CameraIcon),
            h('span', null,
              h('span', null, t('menu.screenshot')),
              h('span', { className: 'dsh-ui-capture-hint' }, t('menu.screenshotHint'))),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-ui-capture-menuitem',
              role: 'menuitem',
              disabled: state.busy,
              onClick: () => choose(() => state.recording ? media.stopRecord() : media.startRecord()),
            },
            h(RecordIcon),
            h('span', null,
              h('span', null, state.recording ? t('menu.stop') : t('menu.record')),
              h('span', { className: 'dsh-ui-capture-hint' }, t('menu.recordHint'))),
          ),
        )
        menu = ReactDOM && ReactDOM.createPortal ? ReactDOM.createPortal(node, document.body) : node
      }

      return h(
        'span',
        { className: 'dsh-ui-capture-header' },
        h(
          'button',
          {
            ref: buttonRef,
            type: 'button',
            className: 'dsh-ui-capture-pill',
            'data-recording': state.recording ? 'true' : 'false',
            title: t('menu.label'),
            onClick: () => setOpen((value) => !value),
            disabled: state.busy,
          },
          h(state.recording ? RecordIcon : CameraIcon),
          h('span', null, label),
        ),
        menu,
      )
    }

    function RecordingOverlay(props) {
      const t = props.t
      const media = props.media
      const [state, setState] = React.useState(media.getState())
      const [, setTick] = React.useState(0)
      React.useEffect(() => {
        const off = media.subscribe(setState)
        return () => { off() }
      }, [media])
      React.useEffect(() => {
        if (!state.recording) return undefined
        const timer = setInterval(() => setTick((value) => value + 1), 500)
        return () => clearInterval(timer)
      }, [state.recording])
      if (!state.recording) return null
      return h(
        'div',
        { className: 'dsh-ui-capture-recordbar' },
        h('span', { className: 'dsh-ui-capture-dot' }),
        h('span', null, t('record.timerLabel') + ' ' + formatElapsed(state.startedAt)),
        h('button', { type: 'button', className: 'dsh-ui-capture-stop', onClick: () => { media.stopRecord() } }, t('record.stop')),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        const dictionaries = [
          ['en', EN],
          ['zh', ZH],
          ['zh-CN', ZH],
          ['zh-TW', ZH],
        ]
        for (const [locale, dict] of dictionaries) {
          ctx.effect(() => {
            try {
              return ctx.locale.register(NS, locale, dict)
            } catch (error) {
              console.warn('[dsh-ui-capture] locale registration failed', locale, error)
              return () => {}
            }
          })
        }
        ctx.effect(installStyles)

        const media = createMediaController(t, notify)
        ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            {
              name: 'conversation.session.header.utilities',
              id: 'ui-capture.header',
              order: 14,
              label: () => t('menu.label'),
              inject: () => ({ t, media }),
            },
            CaptureMenu,
          ),
        ))
        ctx.effect(() => ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'ui-capture.recording',
              order: 40,
              label: () => t('record.timerLabel'),
              inject: () => ({ t, media }),
            },
            RecordingOverlay,
          ),
        ))

        ctx.effect(() => installDropListeners(t))
      },
    }
  },
})
