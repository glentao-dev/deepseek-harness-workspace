/**
 * CLI / MCP 工作台 —— 浏览器半（DSH 0.4.1-alpha.1）。
 *
 * - 顶栏注入独立的 CLI / MCP 菜单条目：CLI 下拉列出本机 CLI，MCP 下拉列出配置里的服务器。
 * - 侧栏 CLI / MCP 两个独立入口，点开即对应工作台：命令运行 / 技能执行 / MCP 任务。
 * - 点击技能直接变成输入栏，提交后新建会话并以 /<skill> 前缀执行专项技能。
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-cli-connector',
  factory(require) {
    const React = require('react');
    const { useCallback, useEffect, useMemo, useRef, useState } = React;
    const h = React.createElement;

    const API = '/cli-connector/api';
    const CSS_ID = 'dsh-cli-connector-css';
    const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Cascadia Mono", monospace';
    const LS_CLI = 'dsh.workbench.cli';
    const LS_MCP = 'dsh.workbench.mcp';
    let PLUGIN_CTX = null;

    const css = `
.dcc-root{flex:1;min-height:0;height:100%;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font-family:inherit;font-size:13px;overflow:hidden}
.dcc-head{flex:none;padding:16px 22px 12px;border-bottom:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.08));display:flex;flex-direction:column;gap:10px}
.dcc-titleRow{display:flex;align-items:center;gap:9px;min-width:0}
.dcc-title{font-size:17px;font-weight:700;letter-spacing:.01em;white-space:nowrap}
.dcc-count{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#6b7280);white-space:nowrap}
.dcc-spacer{flex:1;min-width:8px}
.dcc-iconBtn{flex:none;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);cursor:pointer}
.dcc-iconBtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.10))}
.dcc-selectRow{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dcc-label{font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280);white-space:nowrap}
.dcc-select{min-width:280px;max-width:100%;height:34px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));background:var(--dsw-alias-bg-base,#fff);color:inherit;font:inherit;font-size:13px;outline:none}
.dcc-select:focus{border-color:var(--dsw-alias-accent,#2e7cf6);box-shadow:0 0 0 2px rgba(46,124,246,.16)}
.dcc-chip{flex:none;font-size:11px;line-height:1.8;padding:0 8px;border-radius:999px;background:rgba(15,157,88,.13);color:#0b7a44;font-weight:600;white-space:nowrap}
.dcc-chip[data-tone=bad]{background:rgba(216,68,63,.13);color:#b33631}
.dcc-chip[data-tone=muted]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-secondary,#6b7280)}
.dcc-btn{height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));background:transparent;color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:12.5px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.dcc-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.dcc-btn:disabled{opacity:.5;cursor:default}
.dcc-btn[data-tone=primary]{background:var(--dsw-alias-accent,#2e7cf6);border-color:transparent;color:#fff;font-weight:600}
.dcc-tabs{display:flex;gap:6px}
.dcc-tab{height:28px;padding:0 12px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font:inherit;font-size:12.5px;cursor:pointer}
.dcc-tab[data-on=true]{background:rgba(46,124,246,.12);color:var(--dsw-alias-accent,#2e7cf6);font-weight:600}
.dcc-body{flex:1;min-height:0;overflow:auto;padding:16px 22px 32px;display:flex;flex-direction:column;gap:14px}
.dcc-card{border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.09));border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-base,#fff)}
.dcc-cardTitle{font-size:15px;font-weight:700}
.dcc-desc{color:var(--dsw-alias-label-secondary,#6b7280);font-size:12.5px;line-height:1.6}
.dcc-kv{display:flex;gap:8px;font-size:12px;line-height:1.55;min-width:0}
.dcc-k{flex:none;width:62px;color:var(--dsw-alias-label-secondary,#8a8f99)}
.dcc-v{min-width:0;word-break:break-all;font-family:${MONO};font-size:11.5px}
.dcc-runRow{display:flex;gap:8px;align-items:center}
.dcc-prefix{flex:none;height:36px;display:inline-flex;align-items:center;padding:0 10px;border-radius:8px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.10));font-family:${MONO};font-weight:700;font-size:12.5px}
.dcc-input{flex:1;min-width:0;height:36px;padding:0 11px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));background:var(--dsw-alias-bg-base,#fff);color:inherit;font-family:${MONO};font-size:12.5px;outline:none;box-sizing:border-box}
.dcc-input:focus,.dcc-area:focus{border-color:var(--dsw-alias-accent,#2e7cf6);box-shadow:0 0 0 2px rgba(46,124,246,.16)}
.dcc-area{width:100%;box-sizing:border-box;min-height:96px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));background:var(--dsw-alias-bg-base,#fff);color:inherit;font:inherit;font-size:13px;line-height:1.6;outline:none;resize:vertical}
.dcc-out{margin:0;padding:11px 13px;border-radius:9px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));font-family:${MONO};font-size:11.5px;line-height:1.55;white-space:pre-wrap;word-break:break-word;max-height:340px;overflow:auto;color:var(--dsw-alias-label-primary,#1f2329)}
.dcc-outMeta{font-size:11.5px;color:var(--dsw-alias-label-secondary,#6b7280);display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.dcc-outMeta b{font-weight:700}
.dcc-empty{padding:30px 16px;text-align:center;color:var(--dsw-alias-label-secondary,#8a8f99);font-size:12.5px;line-height:1.7}
.dcc-skillList{display:flex;flex-direction:column;gap:6px;max-height:280px;overflow:auto}
.dcc-skill{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:9px;border:1px solid transparent;cursor:pointer;text-align:left;background:transparent;color:inherit;font:inherit;width:100%}
.dcc-skill:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));border-color:var(--dsw-alias-border-l3,rgba(0,0,0,.08))}
.dcc-skillName{flex:none;font-family:${MONO};font-weight:700;font-size:12px}
.dcc-skillDesc{flex:1;min-width:0;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dcc-skillGo{flex:none;color:var(--dsw-alias-accent,#2e7cf6);font-size:12px;font-weight:600}
.dcc-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#1f2329;color:#fff;font-size:12px;padding:7px 12px;border-radius:8px;z-index:2147483000;box-shadow:0 6px 24px rgba(0,0,0,.22);max-width:70vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcc-warn{padding:9px 12px;border-radius:9px;background:rgba(255,159,0,.12);color:#9a5b00;font-size:12.5px;line-height:1.55}
.dcc-ok{padding:9px 12px;border-radius:9px;background:rgba(15,157,88,.10);color:#0b7a44;font-size:12.5px;line-height:1.55}
.dcc-err{padding:9px 12px;border-radius:9px;background:rgba(216,68,63,.10);color:#b33631;font-size:12.5px;line-height:1.55}
.dcm-dropdown{position:fixed;z-index:2147482000;width:360px;max-width:calc(100vw - 16px);max-height:min(70vh,540px);display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);border:1px solid rgba(0,0,0,.12);border-radius:10px;box-shadow:0 12px 36px rgba(0,0,0,.18);overflow:hidden;font-family:system-ui,'Microsoft YaHei',sans-serif;font-size:13px}
.dcm-ddHead{padding:8px;border-bottom:1px solid rgba(0,0,0,.07);display:flex;flex-direction:column;gap:6px;flex:none}
.dcm-ddTitle{font-size:12px;font-weight:700;color:#6b7280;padding:0 2px}
.dcm-ddSearch{height:30px;padding:0 9px;border-radius:7px;border:1px solid rgba(0,0,0,.14);background:#fff;font:inherit;font-size:12.5px;outline:none}
.dcm-ddBody{flex:1;min-height:0;overflow:auto;padding:4px}
.dcm-ddGroup{padding:7px 9px 3px;font-size:11px;font-weight:700;color:#8a8f99;letter-spacing:.04em}
.dcm-ddItem{display:flex;align-items:center;gap:8px;width:100%;padding:7px 9px;border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;cursor:pointer;text-align:left}
.dcm-ddItem:hover{background:rgba(127,127,127,.12)}
.dcm-ddDot{flex:none;width:7px;height:7px;border-radius:50%;background:#0f9d58}
.dcm-ddDot[data-off=true]{background:#c0c4cc}
.dcm-ddName{flex:none;font-family:${MONO};font-weight:700;font-size:12px}
.dcm-ddDesc{flex:1;min-width:0;color:#6b7280;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dcm-ddTag{flex:none;font-size:10.5px;color:#8a8f99}
.dcm-ddEmpty{padding:18px 12px;text-align:center;color:#8a8f99;font-size:12.5px}
.dcm-ddLoading{padding:18px 12px;text-align:center;color:#8a8f99;font-size:12.5px}
.dcm-ddArrow{flex:none;width:18px;padding:3px 0;text-align:center;color:#8a8f99;font-size:11px;cursor:pointer;border-radius:4px}
.dcm-ddArrow:hover{color:var(--dsw-alias-accent,#2e7cf6);background:rgba(46,124,246,.10)}
.dcm-submenu{position:fixed;z-index:2147482100;width:330px;max-width:calc(100vw - 16px);max-height:min(62vh,480px);display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);border:1px solid rgba(0,0,0,.12);border-radius:10px;box-shadow:0 12px 36px rgba(0,0,0,.18);overflow:hidden;font-family:system-ui,'Microsoft YaHei',sans-serif;font-size:13px}
.dcm-subHead{flex:none;padding:9px 11px 7px;border-bottom:1px solid rgba(0,0,0,.07);background:rgba(127,127,127,.05)}
.dcm-subTitle{font-size:12px;font-weight:700;font-family:ui-monospace,Consolas,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dcm-subHint{font-size:11px;color:#8a8f99;margin-top:2px}
.dcm-subBody{flex:1;min-height:0;overflow:auto;padding:5px}
.dcm-subItem{display:flex;flex-direction:column;gap:2px;width:100%;padding:7px 9px;border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;cursor:pointer;text-align:left}
.dcm-subItem:hover{background:rgba(127,127,127,.12)}
.dcm-subName{font-family:ui-monospace,Consolas,monospace;font-size:12px;font-weight:700;color:var(--dsw-alias-accent,#2e7cf6)}
.dcm-subDesc{font-size:11.5px;color:#6b7280;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dcm-subAll{margin:5px 4px 2px;width:calc(100% - 8px);padding:7px 9px;border:0;border-top:1px solid rgba(0,0,0,.07);border-radius:0 0 6px 6px;background:transparent;color:#6b7280;font:inherit;font-size:11.5px;text-align:left;cursor:pointer}
.dcm-subAll:hover{color:var(--dsw-alias-accent,#2e7cf6)}
`;

    function installCss() {
      if (typeof document === 'undefined') return () => {};
      const existing = document.getElementById(CSS_ID);
      if (existing !== null) return () => {};
      const tag = document.createElement('style');
      tag.id = CSS_ID;
      tag.textContent = css;
      document.head.appendChild(tag);
      return () => { if (tag.parentNode !== null) tag.parentNode.removeChild(tag); };
    }

    // ------------------------------------------------------------ shared state
    const store = { cli: null, mcp: null, skill: null, listeners: new Set() };
    try { store.cli = window.localStorage.getItem(LS_CLI) || null; } catch (e) {}
    try { store.mcp = window.localStorage.getItem(LS_MCP) || null; } catch (e) {}
    function setStore(patch) {
      Object.assign(store, patch);
      try { if ('cli' in patch) window.localStorage.setItem(LS_CLI, String(patch.cli || '')); } catch (e) {}
      try { if ('mcp' in patch) window.localStorage.setItem(LS_MCP, String(patch.mcp || '')); } catch (e) {}
      Array.from(store.listeners).forEach(function (fn) { try { fn(); } catch (e) {} });
    }
    function useStore() {
      const [, setTick] = useState(0);
      useEffect(function () {
        const fn = function () { setTick(function (x) { return x + 1; }); };
        store.listeners.add(fn);
        return function () { store.listeners.delete(fn); };
      }, []);
      return store;
    }

    async function api(path, options) {
      const opts = options || {};
      const headers = { accept: 'application/json' };
      if (opts.body !== undefined) headers['content-type'] = 'application/json';
      const response = await fetch(API + path, {
        method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
        credentials: 'same-origin',
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
      let payload = null;
      try { payload = await response.json(); } catch (e) {}
      if (!response.ok || !payload || payload.ok === false) {
        throw new Error((payload && payload.message) || ('HTTP ' + response.status));
      }
      return payload;
    }

    function safeLayout() {
      try { return PLUGIN_CTX && typeof PLUGIN_CTX.get === 'function' ? PLUGIN_CTX.get('layout') : undefined; } catch (e) { return undefined; }
    }
    function selectPanel(ctx, key) {
      try {
        const layout = (ctx && typeof ctx.get === 'function' ? ctx.get('layout') : undefined) || safeLayout();
        if (layout && typeof layout.selectPanel === 'function') { layout.selectPanel(key); return; }
      } catch (e) {}
      try {
        const row = key === null ? null : document.querySelector('[data-dsh-panel-id=' + JSON.stringify(String(key)) + ']');
        if (row) row.click();
      } catch (e) {}
    }

    async function launchSession(ctx, text, title) {
      const sessions = (ctx && ctx.sessions) || (ctx && typeof ctx.get === 'function' ? ctx.get('sessions') : undefined);
      if (!sessions || typeof sessions.create !== 'function') throw new Error('会话服务不可用');
      const sessionId = await sessions.create({});
      const ref = sessions.retain(sessionId, { source: 'cliWorkbench', facets: { conversation: true }, connection: true });
      try {
        await ref.ready;
        const binding = ref.binding || (typeof sessions.binding === 'function' ? sessions.binding(sessionId) : undefined);
        const session = binding && binding.session;
        if (!session) throw new Error('会话尚未就绪');
        if (title) { try { await session.rename(title); } catch (e) {} }
        const result = await session.prompt([{ type: 'text', text: text }], 'queue');
        if (!result || result.ok !== true) {
          const message = result && result.error && result.error.message ? result.error.message : '发送失败';
          throw new Error(message);
        }
      } finally {
        setTimeout(function () { try { ref.release(); } catch (e) {} }, 15000);
      }
      try { const nav = ctx.uiWorkspace || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined); if (nav && typeof nav.openSession === 'function') nav.openSession(sessionId); } catch (e) {}
      selectPanel(ctx, null);
      return sessionId;
    }

    function splitArgs(input) {
      const text = String(input || '');
      const args = []; let cur = ''; let quote = ''; let has = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quote) {
          if (ch === quote) { quote = ''; continue; }
          if (ch === '\\' && i + 1 < text.length && (text[i + 1] === quote || text[i + 1] === '\\')) { cur += text[++i]; continue; }
          cur += ch; continue;
        }
        if (ch === '"' || ch === "'") { quote = ch; has = true; continue; }
        if (/\s/.test(ch)) { if (has || cur !== '') { args.push(cur); cur = ''; has = false; } continue; }
        cur += ch;
      }
      if (has || cur !== '') args.push(cur);
      return args;
    }

    // ------------------------------------------------------------ icons
    function Svg(props) {
      return h('svg', { viewBox: '0 0 16 16', width: props.size || 16, height: props.size || 16, fill: 'none', stroke: 'currentColor', strokeWidth: props.strokeWidth || 1.4, 'aria-hidden': true, style: { display: 'block' } }, props.children);
    }
    function TerminalIcon(props) {
      return h(Svg, { size: props.size, strokeWidth: props.active ? 1.7 : 1.4 },
        h('rect', { x: 1.75, y: 2.75, width: 12.5, height: 10.5, rx: 2.25 }),
        h('path', { d: 'M4.6 6.05 6.85 8.1 4.6 10.15', strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M8.35 10.35h3.05', strokeLinecap: 'round' }));
    }
    function PlugIcon(props) {
      return h(Svg, { size: props.size, strokeWidth: props.active ? 1.7 : 1.4 },
        h('path', { d: 'M6 2.2v3.1M10 2.2v3.1', strokeLinecap: 'round' }),
        h('path', { d: 'M4.2 5.3h7.6v2.2a3.8 3.8 0 0 1-7.6 0z', strokeLinejoin: 'round' }),
        h('path', { d: 'M8 11.3v2.5', strokeLinecap: 'round' }));
    }
    function RefreshIcon() {
      return h(Svg, { size: 13, strokeWidth: 1.5 }, h('path', { d: 'M13 8a5 5 0 1 1-1.6-3.7', strokeLinecap: 'round' }), h('path', { d: 'M13 2.6V5h-2.4', strokeLinecap: 'round', strokeLinejoin: 'round' }));
    }
    function CloseIcon() {
      return h(Svg, { size: 13, strokeWidth: 1.6 }, h('path', { d: 'M4 4l8 8M12 4l-8 8', strokeLinecap: 'round' }));
    }
    function formatMs(ms) { if (!Number.isFinite(ms)) return ''; return ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s'; }

    // ------------------------------------------------------------ skill runner
    function SkillRunner(props) {
      const skill = props.skill;
      const [text, setText] = useState('');
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState('');
      const ctx = PLUGIN_CTX;
      const run = async function () {
        const input = text.trim();
        if (input === '' || busy) return;
        setBusy(true); setError('');
        try { await launchSession(ctx, '/' + skill.name + ' ' + input, '技能·' + skill.name); }
        catch (e) { setError(String(e && e.message ? e.message : e)); setBusy(false); }
      };
      return h('div', { className: 'dcc-body' },
        h('div', { className: 'dcc-selectRow' },
          h('button', { type: 'button', className: 'dcc-btn', onClick: props.onBack }, '← 返回'),
          h('span', { className: 'dcc-chip', 'data-tone': 'muted' }, '专项技能'),
          h('span', { className: 'dcc-title', style: { fontSize: 15 } }, '/' + skill.name)),
        h('div', { className: 'dcc-desc' }, skill.description || '（无摘要）'),
        h('textarea', { className: 'dcc-area', autoFocus: true, value: text, placeholder: '输入任务说明，提交后将在新会话直接调用「/' + skill.name + '」…', onChange: function (e) { setText(e.target.value); }, onKeyDown: function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } } }),
        h('div', { className: 'dcc-runRow' },
          h('span', { className: 'dcc-desc', style: { flex: 1 } }, '将新建会话并直接执行该专项技能 · Ctrl+Enter 提交'),
          h('button', { type: 'button', className: 'dcc-btn', 'data-tone': 'primary', disabled: busy || text.trim() === '', onClick: run }, busy ? '执行中…' : '执行专项技能')),
        error !== '' ? h('div', { className: 'dcc-err' }, '执行失败：' + error) : null);
    }

    // ------------------------------------------------------------ CLI workbench
    function CliWorkbench(props) {
      const s = useStore();
      const ctx = PLUGIN_CTX;
      const [data, setData] = useState(null);
      const [error, setError] = useState('');
      const [loading, setLoading] = useState(true);
      const [skills, setSkills] = useState(null);
      const [tab, setTab] = useState('run');
      const [args, setArgs] = useState('');
      const [running, setRunning] = useState(false);
      const [result, setResult] = useState(null);
      const [skillQuery, setSkillQuery] = useState('');
      const [toast, setToast] = useState('');
      const toastTimer = useRef(null);
      const alive = useRef(true);

      const showToast = useCallback(function (txt) {
        setToast(txt);
        if (toastTimer.current) window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(function () { setToast(''); }, 1800);
      }, []);

      const load = useCallback(async function () {
        setLoading(true); setError('');
        try { const payload = await api('/list'); if (!alive.current) return; setData(payload); }
        catch (e) { if (alive.current) setError(String(e && e.message ? e.message : e)); }
        finally { if (alive.current) setLoading(false); }
      }, []);
      useEffect(function () {
        alive.current = true; load();
        return function () { alive.current = false; if (toastTimer.current) window.clearTimeout(toastTimer.current); };
      }, [load]);

      const items = Array.isArray(data && data.items) ? data.items : [];
      const current = items.find(function (it) { return it.id === s.cli; }) || items.find(function (it) { return it.status === 'ready'; }) || items[0] || null;
      const currentId = current ? current.id : '';

      useEffect(function () {
        if (currentId === '') return undefined;
        setArgs(''); setResult(null); setSkillQuery('');
        let cancelled = false; setSkills(null);
        api('/skills/list?command=' + encodeURIComponent(currentId))
          .then(function (payload) { if (!cancelled) setSkills(payload); })
          .catch(function () { if (!cancelled) setSkills({ related: [], all: [], total: 0 }); });
        return function () { cancelled = true; };
      }, [currentId]);

      const run = async function (probeOnly) {
        if (!current || running) return;
        setRunning(true); setResult(null);
        try {
          const payload = probeOnly
            ? await api('/probe', { body: { command: current.id } })
            : await api('/run', { body: { command: current.id, args: splitArgs(args) } });
          setResult(payload.result || { error: '空结果' });
        } catch (e) { setResult({ error: String(e && e.message ? e.message : e) }); }
        finally { setRunning(false); }
      };

      const reveal = function () {
        if (!current) return;
        api('/reveal', { body: { command: current.id } })
          .then(function (p) { if (!p || p.ok !== true) showToast((p && p.message) || '打开位置失败'); })
          .catch(function (e) { showToast(String(e.message || e)); });
      };

      if (s.skill && s.skill.origin !== 'mcp') {
        return h('div', { className: 'dcc-root' },
          h(SkillRunner, { skill: s.skill, onBack: function () { setStore({ skill: null }); } }),
          toast === '' ? null : h('div', { className: 'dcc-toast' }, toast));
      }

      const categories = Array.isArray(data && data.categories) ? data.categories : [];
      const knownCats = new Set(categories.map(function (c) { return c.id; }));
      const related = skills && Array.isArray(skills.related) ? skills.related : [];
      const allSkills = skills && Array.isArray(skills.all) ? skills.all : [];
      const q = skillQuery.trim().toLowerCase();
      const filteredAll = (q === '' ? allSkills : allSkills.filter(function (sk) { return (sk.name + ' ' + sk.description).toLowerCase().indexOf(q) >= 0; })).slice(0, 80);
      const pickSkill = function (sk) { setStore({ skill: { name: sk.name, description: sk.description || '', origin: 'cli', target: currentId } }); };

      const skillRow = function (sk) {
        return h('button', { type: 'button', key: sk.name, className: 'dcc-skill', onClick: function () { pickSkill(sk); } },
          h('span', { className: 'dcc-skillName' }, '/' + sk.name),
          h('span', { className: 'dcc-skillDesc', title: sk.description }, sk.description),
          h('span', { className: 'dcc-skillGo' }, '输入任务 →'));
      };

      return h('div', { className: 'dcc-root' },
        h('header', { className: 'dcc-head' },
          h('div', { className: 'dcc-titleRow' },
            h('span', { style: { display: 'inline-flex', color: 'var(--dsw-alias-label-secondary,#6b7280)' } }, h(TerminalIcon, { size: 18 })),
            h('span', { className: 'dcc-title' }, 'CLI 工作台'),
            h('span', { className: 'dcc-count' }, loading && data === null ? '扫描中…' : '本机 ' + items.filter(function (it) { return it.status === 'ready'; }).length + ' 个可用'),
            h('span', { className: 'dcc-spacer' }),
            h('button', { type: 'button', className: 'dcc-iconBtn', onClick: load, title: '重新扫描本机 CLI' }, h(RefreshIcon)),
            typeof props.close === 'function' ? h('button', { type: 'button', className: 'dcc-iconBtn', onClick: props.close, title: '关闭面板（Esc）' }, h(CloseIcon)) : null),
          h('div', { className: 'dcc-selectRow' },
            h('span', { className: 'dcc-label' }, '选择 CLI'),
            h('select', { className: 'dcc-select', value: currentId, onChange: function (e) { setStore({ cli: e.target.value, skill: null }); }, 'aria-label': '选择本机 CLI' },
              categories.map(function (cat) {
                const rows = items.filter(function (it) { return it.category === cat.id; });
                if (rows.length === 0) return null;
                return h('optgroup', { key: cat.id, label: cat.title }, rows.map(function (it) {
                  return h('option', { key: it.id, value: it.id }, it.id + ' — ' + (it.title || it.description || '') + (it.status === 'ready' ? '' : '（缺失）'));
                }));
              }),
              items.filter(function (it) { return !knownCats.has(it.category); }).map(function (it) {
                return h('option', { key: it.id, value: it.id }, it.id + ' — ' + (it.title || ''));
              })),
            current ? h('span', { className: 'dcc-chip', 'data-tone': current.status === 'ready' ? undefined : 'bad' }, current.status === 'ready' ? '可用' : '缺失') : null,
            current ? h('button', { type: 'button', className: 'dcc-btn', onClick: reveal }, '打开位置') : null),
          h('div', { className: 'dcc-tabs' },
            h('button', { type: 'button', className: 'dcc-tab', 'data-on': tab === 'run' ? 'true' : 'false', onClick: function () { setTab('run'); } }, '运行命令'),
            h('button', { type: 'button', className: 'dcc-tab', 'data-on': tab === 'skills' ? 'true' : 'false', onClick: function () { setTab('skills'); } }, '专项技能' + (related.length ? ' · ' + related.length : '')))),
        h('div', { className: 'dcc-body' },
          error !== '' ? h('div', { className: 'dcc-err' }, '读取失败：' + error + ' ', h('button', { type: 'button', className: 'dcc-btn', onClick: load }, '重试'))
            : loading && data === null ? h('div', { className: 'dcc-empty' }, '正在扫描本机 CLI…')
            : !current ? h('div', { className: 'dcc-empty' }, '没有发现本机 CLI。')
            : tab === 'run' ? h(React.Fragment, null,
                h('div', { className: 'dcc-card' },
                  h('div', { className: 'dcc-cardTitle' }, current.id + ' · ' + (current.title || '命令行工具')),
                  h('div', { className: 'dcc-desc' }, current.description || '—'),
                  h('div', { className: 'dcc-kv' }, h('span', { className: 'dcc-k' }, '入口'), h('span', { className: 'dcc-v' }, current.wrapper || current.entry || '（未找到）')),
                  h('div', { className: 'dcc-kv' }, h('span', { className: 'dcc-k' }, '示例'), h('span', { className: 'dcc-v' }, current.usage || current.id))),
                h('div', { className: 'dcc-card' },
                  h('div', { className: 'dcc-runRow' },
                    h('span', { className: 'dcc-prefix' }, current.id),
                    h('input', { className: 'dcc-input', value: args, placeholder: '输入参数，例如 --help 或 status（自动按引号拆分）', onChange: function (e) { setArgs(e.target.value); }, onKeyDown: function (e) { if (e.key === 'Enter') { e.preventDefault(); run(false); } } }),
                    h('button', { type: 'button', className: 'dcc-btn', 'data-tone': 'primary', disabled: running, onClick: function () { run(false); } }, running ? '执行中…' : '执行')),
                  h('div', { className: 'dcc-runRow' },
                    h('span', { className: 'dcc-desc', style: { flex: 1 } }, '在当前会话的工作区里运行；最长 3 分钟，输出超过 256 KB 截断。'),
                    h('button', { type: 'button', className: 'dcc-btn', disabled: running || current.status !== 'ready', onClick: function () { run(true); } }, '只读检测')),
                  result != null ? (result.error !== undefined
                    ? h('div', { className: 'dcc-err' }, '执行失败：' + String(result.error))
                    : h(React.Fragment, null,
                        h('div', { className: 'dcc-outMeta' },
                          h('b', null, result.timedOut ? '执行超时' : result.ok ? '执行成功' : '执行结束（非零退出）'),
                          h('span', null, ['退出码 ' + (result.code === null ? '—' : result.code), formatMs(result.ms), result.truncated ? '输出已截断' : ''].filter(Boolean).join(' · '))),
                        h('pre', { className: 'dcc-out' }, result.output === '' ? '（无输出）' : result.output))) : null))
            : h(React.Fragment, null,
                h('div', { className: 'dcc-card' },
                  h('div', { className: 'dcc-cardTitle' }, '本 CLI 关联的技能'),
                  related.length === 0
                    ? h('div', { className: 'dcc-desc' }, '没有通过名称/清单匹配到专属技能，可在下方「全部技能」中选择。')
                    : h('div', { className: 'dcc-skillList' }, related.map(skillRow))),
                h('div', { className: 'dcc-card' },
                  h('div', { className: 'dcc-cardTitle' }, '全部技能 · ' + allSkills.length),
                  h('input', { className: 'dcc-input', style: { fontFamily: 'inherit' }, value: skillQuery, placeholder: '搜索技能名称或说明…', onChange: function (e) { setSkillQuery(e.target.value); } }),
                  skills === null ? h('div', { className: 'dcc-desc' }, '读取技能索引…')
                    : h('div', { className: 'dcc-skillList' }, filteredAll.length === 0 ? h('div', { className: 'dcc-desc' }, '没有匹配的技能。') : filteredAll.map(skillRow))))));
    }

    // ------------------------------------------------------------ MCP workbench
    function McpWorkbench(props) {
      const s = useStore();
      const [data, setData] = useState(null);
      const [error, setError] = useState('');
      const [loading, setLoading] = useState(true);
      const [text, setText] = useState('');
      const [busy, setBusy] = useState(false);
      const [runError, setRunError] = useState('');
      const [mcpSkills, setMcpSkills] = useState(null);
      const alive = useRef(true);

      const load = useCallback(async function () {
        setLoading(true); setError('');
        try { const payload = await api('/mcp/list'); if (alive.current) setData(payload); }
        catch (e) { if (alive.current) setError(String(e && e.message ? e.message : e)); }
        finally { if (alive.current) setLoading(false); }
      }, []);
      useEffect(function () {
        alive.current = true; load();
        return function () { alive.current = false; };
      }, [load]);

      const servers = Array.isArray(data && data.servers) ? data.servers : [];
      const current = servers.find(function (sv) { return sv.name === s.mcp; }) || servers[0] || null;
      const currentName = current ? current.name : '';
      useEffect(function () {
        setText(''); setRunError(''); setBusy(false); setMcpSkills(null);
        if (currentName === '') return undefined;
        let cancelled = false;
        api('/skills/list?mcp=' + encodeURIComponent(currentName))
          .then(function (payload) { if (!cancelled) setMcpSkills(payload); })
          .catch(function () { if (!cancelled) setMcpSkills({ related: [], all: [] }); });
        return function () { cancelled = true; };
      }, [currentName]);

      const run = async function () {
        const input = text.trim();
        if (!current || input === '' || busy || current.disabled) return;
        setBusy(true); setRunError('');
        try {
          const prompt = '请使用 MCP 服务器「' + current.name + '」提供的工具完成下面的任务。只依据真实调用结果作答，不要编造。'
            + '\n\n任务：' + input;
          await launchSession(PLUGIN_CTX, prompt, 'MCP·' + current.name);
        } catch (e) { setRunError(String(e && e.message ? e.message : e)); setBusy(false); }
      };

      if (s.skill && s.skill.origin === 'mcp') {
        return h('div', { className: 'dcc-root' },
          h(SkillRunner, { skill: s.skill, onBack: function () { setStore({ skill: null }); } }));
      }

      const mcpRelated = mcpSkills && Array.isArray(mcpSkills.related) ? mcpSkills.related : [];

      return h('div', { className: 'dcc-root' },
        h('header', { className: 'dcc-head' },
          h('div', { className: 'dcc-titleRow' },
            h('span', { style: { display: 'inline-flex', color: 'var(--dsw-alias-label-secondary,#6b7280)' } }, h(PlugIcon, { size: 18 })),
            h('span', { className: 'dcc-title' }, 'MCP 工作台'),
            h('span', { className: 'dcc-count' }, loading && data === null ? '读取中…' : servers.length + ' 个服务器'),
            h('span', { className: 'dcc-spacer' }),
            h('button', { type: 'button', className: 'dcc-iconBtn', onClick: load, title: '重新读取 MCP 配置' }, h(RefreshIcon)),
            typeof props.close === 'function' ? h('button', { type: 'button', className: 'dcc-iconBtn', onClick: props.close, title: '关闭面板（Esc）' }, h(CloseIcon)) : null),
          h('div', { className: 'dcc-selectRow' },
            h('span', { className: 'dcc-label' }, '选择 MCP'),
            h('select', { className: 'dcc-select', value: currentName, onChange: function (e) { setStore({ mcp: e.target.value }); }, 'aria-label': '选择 MCP 服务器' },
              servers.length === 0 ? h('option', { value: '' }, '（没有配置 MCP 服务器）') : servers.map(function (sv) {
                return h('option', { key: sv.id, value: sv.name }, sv.name + ' · ' + sv.transport + (sv.disabled ? '（停用）' : ''));
              })),
            current ? h('span', { className: 'dcc-chip', 'data-tone': current.disabled ? 'muted' : undefined }, current.disabled ? '已停用' : '已启用') : null)),
        h('div', { className: 'dcc-body' },
          error !== '' ? h('div', { className: 'dcc-err' }, '读取失败：' + error + ' ', h('button', { type: 'button', className: 'dcc-btn', onClick: load }, '重试'))
            : loading && data === null ? h('div', { className: 'dcc-empty' }, '正在读取 MCP 配置…')
            : !current ? h('div', { className: 'dcc-empty' }, 'DSH 配置里没有 MCP 服务器。可在侧栏「MCP连接器」里添加。')
            : h(React.Fragment, null,
                current.disabled ? h('div', { className: 'dcc-warn' }, '该 MCP 服务器在配置里处于停用状态；请先在「MCP连接器」或配置中启用，再发起任务。') : null,
                h('div', { className: 'dcc-card' },
                  h('div', { className: 'dcc-cardTitle' }, current.name),
                  h('div', { className: 'dcc-kv' }, h('span', { className: 'dcc-k' }, '传输'), h('span', { className: 'dcc-v' }, current.transport || '—')),
                  current.command ? h('div', { className: 'dcc-kv' }, h('span', { className: 'dcc-k' }, '命令'), h('span', { className: 'dcc-v' }, current.command)) : null,
                  current.url ? h('div', { className: 'dcc-kv' }, h('span', { className: 'dcc-k' }, '地址'), h('span', { className: 'dcc-v' }, current.url.replace(/\?.*$/, ''))) : null,
                  h('div', { className: 'dcc-kv' }, h('span', { className: 'dcc-k' }, '配置'), h('span', { className: 'dcc-v' }, current.id + ' @ ' + (current.source || 'cordis')))),
                h('div', { className: 'dcc-card' },
                  h('div', { className: 'dcc-cardTitle' }, '本 MCP 关联的技能'),
                  mcpSkills === null ? h('div', { className: 'dcc-desc' }, '读取技能索引…')
                    : mcpRelated.length === 0 ? h('div', { className: 'dcc-desc' }, '没有关联到专属技能，可直接在下方输入任务交给该 MCP。')
                    : h('div', { className: 'dcc-skillList' }, mcpRelated.map(function (sk) {
                        return h('button', { type: 'button', key: sk.name, className: 'dcc-skill', onClick: function () { setStore({ skill: { name: sk.name, description: sk.description || '', origin: 'mcp', target: current.name } }); } },
                          h('span', { className: 'dcc-skillName' }, '/' + sk.name),
                          h('span', { className: 'dcc-skillDesc', title: sk.description }, sk.description),
                          h('span', { className: 'dcc-skillGo' }, '输入任务 →'));
                      }))),
                h('div', { className: 'dcc-card' },
                  h('div', { className: 'dcc-cardTitle' }, '交给这个 MCP 执行'),
                  h('textarea', { className: 'dcc-area', value: text, placeholder: '描述要交给「' + current.name + '」完成的任务…', onChange: function (e) { setText(e.target.value); }, onKeyDown: function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } } }),
                  h('div', { className: 'dcc-runRow' },
                    h('span', { className: 'dcc-desc', style: { flex: 1 } }, '将新建会话并让助手调用该 MCP 的工具 · Ctrl+Enter 提交'),
                    h('button', { type: 'button', className: 'dcc-btn', 'data-tone': 'primary', disabled: busy || current.disabled || text.trim() === '', onClick: run }, busy ? '执行中…' : '交给 MCP 执行')),
                  runError !== '' ? h('div', { className: 'dcc-err' }, '执行失败：' + runError) : null))));
    }

    function CliPanel(props) { return h(CliWorkbench, props); }
    function McpPanel(props) { return h(McpWorkbench, props); }

    // ------------------------------------------------------------ top-bar menus
    function installTopMenus() {
      if (typeof document === 'undefined') return function () {};
      let dropdown = null; let currentName = '';
      let submenu = null; let submenuKey = ''; let submenuShowTimer = null; let submenuHideTimer = null;
      function closeSubmenu() {
        if (submenu) { try { submenu.remove(); } catch (e) {} submenu = null; }
        submenuKey = '';
      }
      function scheduleCloseSubmenu() {
        if (submenuHideTimer) window.clearTimeout(submenuHideTimer);
        submenuHideTimer = window.setTimeout(function () { submenuHideTimer = null; closeSubmenu(); }, 260);
      }
      function cancelCloseSubmenu() {
        if (submenuHideTimer) { window.clearTimeout(submenuHideTimer); submenuHideTimer = null; }
      }
      function closeMenu() {
        if (submenuShowTimer) { window.clearTimeout(submenuShowTimer); submenuShowTimer = null; }
        cancelCloseSubmenu();
        closeSubmenu();
        if (dropdown) { try { dropdown.remove(); } catch (e) {} dropdown = null; }
        currentName = '';
        try {
          const host = document.querySelector('[data-windows-menu]');
          if (host && host.shadowRoot) host.shadowRoot.querySelectorAll('button[data-dcm-top]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
        } catch (e) {}
      }
      function onDocDown(e) {
        if (!dropdown) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (dropdown.contains(e.target)) return;
        if (submenu && submenu.contains(e.target)) return;
        for (let i = 0; i < path.length; i++) {
          const n = path[i];
          if (n && n.getAttribute && n.getAttribute('data-dcm-top')) return;
        }
        closeMenu();
      }
      function mk(tag, cls, text) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text !== undefined) el.textContent = text;
        return el;
      }


      function openCliWorkbench(id) { setStore({ cli: id, skill: null }); closeMenu(); selectPanel(PLUGIN_CTX, 'cli-connector'); }
      function openMcpWorkbench(name) { setStore({ mcp: name, skill: null }); closeMenu(); selectPanel(PLUGIN_CTX, 'mcp-workbench'); }

      function openSkillFromMenu(kind, id, skill) {
        closeMenu();
        const origin = kind === 'mcp' ? 'mcp' : 'cli';
        const payload = { skill: { name: skill.name, description: skill.description || '', origin: origin, target: id } };
        if (origin === 'mcp') payload.mcp = id; else payload.cli = id;
        setStore(payload);
        selectPanel(PLUGIN_CTX, origin === 'mcp' ? 'mcp-workbench' : 'cli-connector');
      }

      function showSkillSubmenu(row, kind, id, title) {
        cancelCloseSubmenu();
        const key = kind + ':' + id;
        if (submenu && submenuKey === key) return;
        closeSubmenu();
        submenuKey = key;
        const box = mk('div', 'dcm-submenu'); box.setAttribute('role', 'menu'); box.setAttribute('data-dcm-submenu', key);
        const head = mk('div', 'dcm-subHead');
        head.appendChild(mk('div', 'dcm-subTitle', title));
        head.appendChild(mk('div', 'dcm-subHint', '选择技能 → 输入栏直接执行'));
        box.appendChild(head);
        const body = mk('div', 'dcm-subBody');
        body.appendChild(mk('div', 'dcm-ddLoading', '读取关联技能…'));
        box.appendChild(body);
        const rect = row.getBoundingClientRect();
        const width = 330;
        let left = rect.right + 4;
        if (left + width > window.innerWidth - 8) left = Math.max(8, rect.left - width - 4);
        const top = Math.max(8, Math.min(window.innerHeight - 280, rect.top - 4));
        box.style.left = left + 'px'; box.style.top = top + 'px';
        box.addEventListener('mouseenter', cancelCloseSubmenu);
        box.addEventListener('mouseleave', scheduleCloseSubmenu);
        document.body.appendChild(box); submenu = box;
        const apiPath = kind === 'mcp'
          ? '/skills/list?mcp=' + encodeURIComponent(id)
          : '/skills/list?command=' + encodeURIComponent(id);
        api(apiPath).then(function (payload) {
          if (submenu !== box || submenuKey !== key) return;
          body.innerHTML = '';
          const related = Array.isArray(payload.related) ? payload.related : [];
          if (!related.length) {
            body.appendChild(mk('div', 'dcm-ddEmpty', '暂无关联到该' + (kind === 'mcp' ? ' MCP' : ' CLI') + '的技能'));
          } else {
            related.forEach(function (sk) {
              const item = mk('button', 'dcm-subItem'); item.type = 'button';
              item.title = sk.description || sk.name;
              item.appendChild(mk('span', 'dcm-subName', '/' + sk.name));
              item.appendChild(mk('span', 'dcm-subDesc', sk.description || ''));
              item.addEventListener('click', function () { openSkillFromMenu(kind, id, sk); });
              body.appendChild(item);
            });
          }
          const allBtn = mk('button', 'dcm-subAll', '打开工作台 · 全部技能 →'); allBtn.type = 'button';
          allBtn.addEventListener('click', function () { if (kind === 'mcp') openMcpWorkbench(id); else openCliWorkbench(id); });
          body.appendChild(allBtn);
        }).catch(function (e) {
          if (submenu !== box) return;
          body.innerHTML = '';
          body.appendChild(mk('div', 'dcm-ddEmpty', '读取失败：' + String(e && e.message ? e.message : e)));
        });
      }

      function armSkillSubmenu(row, kind, id, title, arrow) {
        row.addEventListener('mouseenter', function () {
          cancelCloseSubmenu();
          if (submenuShowTimer) window.clearTimeout(submenuShowTimer);
          submenuShowTimer = window.setTimeout(function () { submenuShowTimer = null; showSkillSubmenu(row, kind, id, title); }, 90);
        });
        row.addEventListener('mouseleave', function () {
          if (submenuShowTimer) { window.clearTimeout(submenuShowTimer); submenuShowTimer = null; }
        });
        if (arrow) {
          arrow.addEventListener('click', function (ev) {
            ev.stopPropagation(); ev.preventDefault();
            if (submenuShowTimer) { window.clearTimeout(submenuShowTimer); submenuShowTimer = null; }
            cancelCloseSubmenu();
            const key = kind + ':' + id;
            if (submenu && submenuKey === key) { closeSubmenu(); return; }
            showSkillSubmenu(row, kind, id, title);
          });
        }
      }

      function renderCliMenu(box, payload) {
        const items = Array.isArray(payload.items) ? payload.items : [];
        const cats = Array.isArray(payload.categories) ? payload.categories : [];
        const body = box.querySelector('.dcm-ddBody');
        body.addEventListener('mouseleave', scheduleCloseSubmenu);
        body.addEventListener('scroll', function () { closeSubmenu(); }, { passive: true });
        function cliItem(it) {
          const btn = mk('button', 'dcm-ddItem'); btn.type = 'button';
          btn.title = (it.title || it.id) + (it.description ? ' — ' + it.description : '');
          const dot = mk('span', 'dcm-ddDot'); dot.setAttribute('data-off', it.status === 'ready' ? 'false' : 'true');
          btn.appendChild(dot);
          btn.appendChild(mk('span', 'dcm-ddName', it.id));
          btn.appendChild(mk('span', 'dcm-ddDesc', it.description || it.title || ''));
          btn.appendChild(mk('span', 'dcm-ddTag', it.status === 'ready' ? '可用' : '缺失'));
          const arrow = mk('span', 'dcm-ddArrow', '▸'); arrow.title = '展开技能（下一级菜单，可点击）';
          arrow.setAttribute('role', 'button'); arrow.setAttribute('aria-label', it.id + ' 的技能');
          btn.appendChild(arrow);
          armSkillSubmenu(btn, 'cli', it.id, it.id + ' · 技能', arrow);
          btn.addEventListener('click', function () { openCliWorkbench(it.id); });
          return btn;
        }
        function draw(keyword) {
          closeSubmenu();
          body.innerHTML = '';
          const kw = String(keyword || '').trim().toLowerCase();
          const rows = items.filter(function (it) {
            return kw === '' || [it.id, it.title, it.description].filter(Boolean).join(' ').toLowerCase().indexOf(kw) >= 0;
          });
          if (rows.length === 0) { body.appendChild(mk('div', 'dcm-ddEmpty', '没有匹配的 CLI')); return; }
          const known = new Set();
          cats.forEach(function (cat) {
            const list = rows.filter(function (it) { return it.category === cat.id; });
            if (!list.length) return;
            list.forEach(function (it) { known.add(it.id); });
            body.appendChild(mk('div', 'dcm-ddGroup', cat.title));
            list.forEach(function (it) { body.appendChild(cliItem(it)); });
          });
          const rest = rows.filter(function (it) { return !known.has(it.id); });
          if (rest.length) { body.appendChild(mk('div', 'dcm-ddGroup', '其他')); rest.forEach(function (it) { body.appendChild(cliItem(it)); }); }
        }
        const head = box.querySelector('.dcm-ddHead');
        const input = mk('input', 'dcm-ddSearch'); input.type = 'search';
        input.placeholder = '搜索本机 CLI（' + items.length + ' 个）…';
        input.addEventListener('input', function () { draw(input.value); });
        head.appendChild(input);
        draw('');
        setTimeout(function () { try { input.focus(); } catch (e) {} }, 30);
      }

      function renderMcpMenu(box, payload) {
        const servers = Array.isArray(payload.servers) ? payload.servers : [];
        const body = box.querySelector('.dcm-ddBody'); body.innerHTML = '';
        body.addEventListener('mouseleave', scheduleCloseSubmenu);
        body.addEventListener('scroll', function () { closeSubmenu(); }, { passive: true });
        if (!servers.length) { body.appendChild(mk('div', 'dcm-ddEmpty', 'DSH 配置里没有 MCP 服务器')); return; }
        servers.forEach(function (sv) {
          const btn = mk('button', 'dcm-ddItem'); btn.type = 'button';
          btn.title = sv.name + ' · ' + sv.transport + (sv.disabled ? '（已停用）' : '');
          const dot = mk('span', 'dcm-ddDot'); dot.setAttribute('data-off', sv.disabled ? 'true' : 'false');
          btn.appendChild(dot);
          btn.appendChild(mk('span', 'dcm-ddName', sv.name));
          btn.appendChild(mk('span', 'dcm-ddDesc', sv.transport || ''));
          btn.appendChild(mk('span', 'dcm-ddTag', sv.disabled ? '已停用' : '已启用'));
          const arrow = mk('span', 'dcm-ddArrow', '▸'); arrow.title = '展开技能（下一级菜单，可点击）';
          arrow.setAttribute('role', 'button'); arrow.setAttribute('aria-label', sv.name + ' 的技能');
          btn.appendChild(arrow);
          armSkillSubmenu(btn, 'mcp', sv.name, sv.name + ' · 技能', arrow);
          btn.addEventListener('click', function () { openMcpWorkbench(sv.name); });
          body.appendChild(btn);
        });
      }

      async function toggleMenu(name, btn) {
        if (currentName === name && dropdown) { closeMenu(); return; }
        closeMenu(); currentName = name; btn.setAttribute('aria-expanded', 'true');
        const rect = btn.getBoundingClientRect();
        const box = mk('div', 'dcm-dropdown'); box.setAttribute('role', 'menu'); box.setAttribute('data-dcm-dropdown', name);
        box.style.left = Math.max(8, Math.min(window.innerWidth - 372, rect.left)) + 'px';
        box.style.top = (rect.bottom + 4) + 'px';
        const head = mk('div', 'dcm-ddHead');
        head.appendChild(mk('div', 'dcm-ddTitle', name === 'CLI' ? '本机 CLI' : 'MCP 服务器'));
        box.appendChild(head);
        const body = mk('div', 'dcm-ddBody'); body.appendChild(mk('div', 'dcm-ddLoading', '正在读取…')); box.appendChild(body);
        document.body.appendChild(box); dropdown = box;
        try {
          if (name === 'CLI') renderCliMenu(box, await api('/list'));
          else renderMcpMenu(box, await api('/mcp/list'));
        } catch (e) {
          body.innerHTML = '';
          body.appendChild(mk('div', 'dcm-ddEmpty', '读取失败：' + String(e && e.message ? e.message : e)));
        }
      }

      function ensureButtons() {
        let bar = null;
        try {
          const host = document.querySelector('[data-windows-menu]');
          bar = host && host.shadowRoot ? host.shadowRoot.querySelector('[role=menubar]') : null;
        } catch (e) { bar = null; }
        if (!bar) return;
        ['CLI', 'MCP'].forEach(function (name) {
          let btn = bar.querySelector('button[data-dcm-top="' + name + '"]');
          if (btn) return;
          btn = document.createElement('button');
          btn.type = 'button'; btn.setAttribute('role', 'menuitem'); btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
          btn.setAttribute('data-dcm-top', name); btn.textContent = name;
          btn.title = name === 'CLI' ? '本机 CLI：下拉选择并打开工作台' : 'MCP 服务器：下拉选择并打开工作台';
          btn.addEventListener('click', function (ev) { ev.stopPropagation(); toggleMenu(name, btn); });
          const cliBtn = bar.querySelector('button[data-dcm-top="CLI"]');
          const shot = Array.from(bar.querySelectorAll('button')).find(function (b) { return /^(截图|Screenshot)$/i.test((b.textContent || '').trim()); });
          if (name === 'MCP' && cliBtn && cliBtn.parentNode === bar) bar.insertBefore(btn, cliBtn.nextSibling);
          else if (shot && shot.nextSibling) bar.insertBefore(btn, shot.nextSibling);
          else bar.appendChild(btn);
        });
      }

      document.addEventListener('mousedown', onDocDown, true);
      const timer = window.setInterval(ensureButtons, 700);
      ensureButtons();
      return function () { window.clearInterval(timer); document.removeEventListener('mousedown', onDocDown, true); closeMenu(); };
    }

    return {
      inject: ['slots', 'sessions', 'uiWorkspace'],
      apply(ctx) {
        PLUGIN_CTX = ctx;
        ctx.effect(function () { return installCss(); }, 'cli-connector: styles');
        ctx.effect(function () { return installTopMenus(); }, 'cli-connector: top menus');
        ctx.effect(function () {
          const onKey = function (event) {
            if (event.key !== 'Escape') return;
            try { const layout = ctx.get('layout'); if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(null); } catch (e) {}
          };
          window.addEventListener('keydown', onKey);
          return function () { window.removeEventListener('keydown', onKey); };
        }, 'cli-connector: esc');

        ctx.slots.inject('sidebar.panellist', function () {
          return ctx.slots.register({ name: 'sidebar.panellist', id: 'cli-connector', order: 45, label: function () { return 'CLI'; } }, TerminalIcon);
        });
        ctx.slots.inject('main', function () {
          return ctx.slots.register({ name: 'main', key: 'cli-connector', inject: function () { return { close: function () { selectPanel(ctx, null); } }; } }, CliPanel);
        });
        ctx.slots.inject('sidebar.panellist', function () {
          return ctx.slots.register({ name: 'sidebar.panellist', id: 'mcp-workbench', order: 46, label: function () { return 'MCP'; } }, PlugIcon);
        });
        ctx.slots.inject('main', function () {
          return ctx.slots.register({ name: 'main', key: 'mcp-workbench', inject: function () { return { close: function () { selectPanel(ctx, null); } }; } }, McpPanel);
        });
      },
    };
  },
});
