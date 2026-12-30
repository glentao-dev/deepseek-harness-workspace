/**
 * DSH 工作台（Client 半）· WorkBuddy 形态
 *
 * 六个页签：首页 / 专家 / 技能 / 连接器 / 定时 / 资料。
 * 专家与技能数据来自本机 WorkBuddy 的目录缓存（tools/import-workbuddy.mjs 导入），
 * 技能装载走 DSH 自己的技能根；连接器走懒加载 MCP 桥。
 *
 * 抗崩：整块面板包在 ErrorBoundary 里，任何请求失败只降级成一行提示。
 */
window.__ModuleLoader__.load({
  id: 'dsh-capability-pack',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useCallback, useRef } = React;

    const API = {
      index: '/capability-pack/index.json',
      experts: '/capability-pack/experts',
      action: '/capability-pack/action',
      files: '/capability-pack/files',
      file: '/capability-pack/file',
    };

    /* ------------------------------ 静态内容 ------------------------------ */

    const MODES = [
      { id: 'office', label: '办公', chips: [
        { label: '制作 PPT', prompt: '帮我做一份 PPT：主题是「」，听众是「」，10 页以内，讲清楚背景、方案、收益。' },
        { label: '写文档', prompt: '帮我写一份文档：类型是「通知/方案/纪要」，对象是「」，要包含背景、做法、时间节点。' },
        { label: '表格分析', prompt: '分析这份表格：我先给你文件。请先看结构，再给结论、异常点和三条可执行建议。' },
        { label: '格式转换', prompt: '把这个文件转成「PDF/Word/Excel」：路径是「」，保留排版。' },
      ] },
      { id: 'dev', label: '开发', chips: [
        { label: '读代码库', prompt: '帮我读一遍当前工作区：先给目录结构和入口，再说明主要模块职责，最后列出可疑点。' },
        { label: '修一个 Bug', prompt: '这个报错帮我定位：「贴报错」。先给最可能的 3 个原因，再逐个验证。' },
        { label: '写测试', prompt: '给「模块」补测试：覆盖正常路径、边界、异常；跑通后告诉我覆盖率变化。' },
        { label: '写脚本', prompt: '写一个脚本完成「任务」：要能在 Windows 上直接跑，失败要有清晰报错。' },
      ] },
      { id: 'design', label: '设计', chips: [
        { label: '配色方案', prompt: '给我 3 套配色方案：主题是「」，每套给主色/辅色/强调色和适用场景。' },
        { label: '界面改造', prompt: '按这张截图改造界面：保留信息层级，给出布局、字号、间距和交互变化。' },
        { label: '文案打磨', prompt: '把这段文案改得更清楚：「」。给出 3 个版本：更短、更具体、更有说服力。' },
        { label: '做封面', prompt: '做一张封面：尺寸「1920x1080」，标题是「」，风格是「简洁/科技/手绘」。' },
      ] },
    ];

    const SCHEDULE_TEMPLATES = [
      { title: '每日 AI 新闻推送', desc: '每天 09:00 汇总当天 AI 领域 3 条重要动态', prompt: '帮我创建一个定时任务：每天早上 9 点，汇总当天 AI 领域最重要的 3 条动态，每条一句话说明为什么重要。' },
      { title: '每日 5 个英语单词', desc: '每天 08:00 推 5 个高频词 + 例句', prompt: '帮我创建一个定时任务：每天早上 8 点，给 5 个高频实用英语单词，每个带音标、中文、一个例句。' },
      { title: '每日儿童睡前故事', desc: '每天 20:30 生成 3-5 分钟故事', prompt: '帮我创建一个定时任务：每天晚上 8:30，给一个 3-5 分钟能读完的温和睡前故事。' },
      { title: '每周工作周报', desc: '每周五 17:00 汇总本周进展', prompt: '帮我创建一个定时任务：每周五下午 5 点，汇总本周的工作进展、遇到的问题、下周计划。' },
      { title: '历史上的今天', desc: '每天 07:30 一条科技/文化事件', prompt: '帮我创建一个定时任务：每天早上 7:30，讲一件历史上的今天发生的科技或文化事件，200 字以内。' },
      { title: '会前准备', desc: '会议前 30 分钟提醒议题与目标', prompt: '帮我创建一个定时任务：每次会议前 30 分钟，提醒我整理议题、目标、待决事项。' },
      { title: '体检预约提醒', desc: '指定日期提醒确认体检', prompt: '帮我创建一个定时任务：在「2026/11/01 07:00」提醒我确认体检时间并带好证件。' },
      { title: '面试准备提醒', desc: '工作日每 2 小时提醒复习', prompt: '帮我创建一个定时任务：工作日每 2 小时提醒我复习一次面试题，并随机出一道高频题。' },
    ];

    /* ------------------------------ 样式 ------------------------------ */

    const C = {
      border: 'var(--dsh-border, #e6e8ec)',
      surface: 'var(--dsh-surface, #fff)',
      text: 'var(--dsh-text, #1f2329)',
      accent: 'var(--dsh-accent, #2f6fed)',
      muted: 'rgba(120,128,140,0.95)',
    };

    const CAT_COLORS = ['#eef2ff', '#e8f7f1', '#fff2e8', '#f3ecff', '#e9f4ff', '#fff0f3', '#f0f5e8'];

    const S = {
      chip: {
        display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px',
        borderRadius: 14, border: `1px solid ${C.border}`, background: C.surface, color: C.text,
        fontSize: 12, cursor: 'pointer', userSelect: 'none',
      },
      dot: { width: 6, height: 6, borderRadius: 3, background: '#16b3a3' },
      panel: {
        position: 'fixed', right: 20, bottom: 84, width: 660, maxWidth: 'calc(100vw - 32px)',
        height: '80vh', maxHeight: 780, display: 'flex', flexDirection: 'column',
        background: C.surface, color: C.text, border: `1px solid ${C.border}`, borderRadius: 18,
        boxShadow: '0 24px 64px rgba(0,0,0,0.22)', zIndex: 60, overflow: 'hidden', fontSize: 13,
      },
      head: { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderBottom: `1px solid ${C.border}` },
      title: { fontWeight: 600, flex: 1 },
      iconBtn: { border: 'none', background: 'transparent', cursor: 'pointer', color: 'inherit', opacity: 0.55, fontSize: 15, padding: 3 },
      tabs: { display: 'flex', gap: 2, padding: '8px 12px 0', flexWrap: 'wrap' },
      tab: (on) => ({
        padding: '6px 13px', borderRadius: 10, cursor: 'pointer', fontSize: 13, border: 'none',
        background: on ? 'rgba(47,111,237,0.1)' : 'transparent',
        color: on ? C.accent : C.text, opacity: on ? 1 : 0.7, fontWeight: on ? 600 : 400,
      }),
      body: { flex: 1, overflowY: 'auto', padding: '12px 16px 16px' },
      hero: { padding: '8px 0 6px', textAlign: 'center' },
      heroTitle: { fontSize: 24, fontWeight: 700, letterSpacing: 0.3 },
      heroSub: { fontSize: 12, color: C.muted, marginTop: 6 },
      modes: { display: 'flex', gap: 6, justifyContent: 'center', margin: '12px 0 14px' },
      mode: (on) => ({
        padding: '6px 16px', borderRadius: 18, cursor: 'pointer', fontSize: 12.5,
        border: `1px solid ${on ? 'transparent' : C.border}`,
        background: on ? C.accent : C.surface, color: on ? '#fff' : C.text,
      }),
      grid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 },
      card: {
        textAlign: 'left', padding: '11px 13px', borderRadius: 12, cursor: 'pointer',
        border: `1px solid ${C.border}`, background: 'transparent', color: 'inherit', fontSize: 12.5,
      },
      cardTitle: { fontWeight: 600, marginBottom: 3 },
      cardDesc: { fontSize: 11.5, color: C.muted, lineHeight: 1.45 },
      sectionHead: { display: 'flex', alignItems: 'center', gap: 8, margin: '14px 0 8px' },
      sectionTitle: { fontSize: 13.5, fontWeight: 700 },
      sectionSub: { fontSize: 11.5, color: C.muted },
      catRow: { display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 },
      catCard: (i) => ({
        flex: '0 0 168px', borderRadius: 12, padding: '10px 12px', cursor: 'pointer',
        background: CAT_COLORS[i % CAT_COLORS.length], border: `1px solid ${C.border}`,
      }),
      catName: { fontWeight: 600, fontSize: 12.5, marginBottom: 2 },
      catLine: { fontSize: 11, color: C.muted, lineHeight: 1.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
      chipRow: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 },
      filter: (on) => ({
        padding: '4px 10px', borderRadius: 12, cursor: 'pointer', fontSize: 11.5,
        border: `1px solid ${on ? 'transparent' : C.border}`,
        background: on ? 'rgba(47,111,237,0.12)' : 'transparent', color: on ? C.accent : C.text,
      }),
      expertCard: {
        display: 'flex', gap: 10, padding: '11px 12px', borderRadius: 12,
        border: `1px solid ${C.border}`, alignItems: 'flex-start',
      },
      avatar: (color) => ({
        flex: '0 0 36px', width: 36, height: 36, borderRadius: 10, background: color,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 15, fontWeight: 700, color: '#334',
      }),
      eName: { fontWeight: 600, fontSize: 12.5 },
      eProf: { fontSize: 11, color: C.muted, marginLeft: 6 },
      eDesc: { fontSize: 11.5, color: C.muted, lineHeight: 1.45, marginTop: 3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },
      tagRow: { display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 },
      tagMini: { fontSize: 10, padding: '1px 6px', borderRadius: 6, background: 'rgba(120,128,140,0.1)', color: C.muted },
      btn: (primary) => ({
        border: `1px solid ${primary ? 'transparent' : C.border}`,
        background: primary ? C.accent : 'transparent', color: primary ? '#fff' : C.text,
        borderRadius: 8, padding: '4px 11px', fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap',
      }),
      row: { display: 'flex', gap: 8, alignItems: 'flex-start', padding: '9px 0', borderBottom: `1px dashed ${C.border}` },
      rowMain: { flex: 1, minWidth: 0 },
      rowTitle: { display: 'flex', alignItems: 'center', gap: 6, fontWeight: 500 },
      desc: { fontSize: 11.5, color: C.muted, marginTop: 2, lineHeight: 1.45, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },
      tag: (on) => ({
        fontSize: 10, padding: '1px 6px', borderRadius: 7, whiteSpace: 'nowrap',
        background: on ? 'rgba(22,179,163,0.14)' : 'rgba(120,120,120,0.12)',
        color: on ? '#0e8c80' : 'inherit', opacity: on ? 1 : 0.75,
      }),
      input: {
        width: '100%', boxSizing: 'border-box', padding: '7px 11px', fontSize: 12.5, borderRadius: 9,
        border: `1px solid ${C.border}`, background: 'transparent', color: 'inherit', outline: 'none',
      },
      empty: { padding: '24px 8px', textAlign: 'center', color: C.muted, fontSize: 12 },
      err: { margin: '8px 0', padding: 10, borderRadius: 9, background: 'rgba(220,60,60,0.1)', color: '#b3261e', fontSize: 12 },
      toast: {
        position: 'absolute', left: '50%', bottom: 16, transform: 'translateX(-50%)',
        background: 'rgba(30,34,40,0.92)', color: '#fff', fontSize: 12, padding: '7px 13px',
        borderRadius: 14, pointerEvents: 'none', maxWidth: '82%',
      },
      footer: { padding: '8px 16px', borderTop: `1px solid ${C.border}`, fontSize: 11, color: C.muted, display: 'flex', gap: 12 },
      filesWrap: { display: 'grid', gridTemplateColumns: '210px 1fr', gap: 10, minHeight: 260 },
      fileList: { overflowY: 'auto', borderRight: `1px solid ${C.border}`, paddingRight: 8, maxHeight: 430 },
      fileRow: (on) => ({
        display: 'flex', justifyContent: 'space-between', gap: 6, padding: '5px 6px', borderRadius: 6,
        cursor: 'pointer', background: on ? 'rgba(47,111,237,0.1)' : 'transparent', fontSize: 12,
      }),
      pre: {
        whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 11.5, lineHeight: 1.55,
        margin: 0, fontFamily: 'ui-monospace, Consolas, monospace', maxHeight: 430, overflow: 'auto',
      },
    };

    /* ------------------------------ 网络 ------------------------------ */

    const getJson = async (url) => {
      const res = await fetch(url, { headers: { accept: 'application/json' } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    };

    const post = async (action, payload) => {
      const res = await fetch(API.action, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    };

    const copyText = async (text) => {
      try { await navigator.clipboard.writeText(text); return true; } catch {
        try {
          const ta = document.createElement('textarea');
          ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select(); document.execCommand('copy');
          document.body.removeChild(ta); return true;
        } catch { return false; }
      }
    };

    const initial = (name) => (name || '?').trim().slice(0, 1).toUpperCase();
    const colorOf = (seed) => {
      let n = 0;
      for (const ch of String(seed)) n = (n * 31 + ch.codePointAt(0)) % 360;
      return `hsl(${n}, 62%, 90%)`;
    };

    /* ------------------------------ 首页 ------------------------------ */

    function Home({ toast, counts }) {
      const [mode, setMode] = useState('office');
      const chips = useMemo(() => MODES.find((m) => m.id === mode)?.chips ?? [], [mode]);
      return h('div', null,
        h('div', { style: S.hero },
          h('div', { style: S.heroTitle }, 'DSH，我帮你'),
          h('div', { style: S.heroSub },
            `已装 ${counts?.installed ?? 0} 个技能 · 可检索 ${counts?.skills ?? 0} 个 · ${counts?.experts ?? 0} 位专家 · ${counts?.mcp ?? 0} 个连接器`),
        ),
        h('div', { style: S.modes }, MODES.map((m) => h('button', {
          key: m.id, style: S.mode(mode === m.id), onClick: () => setMode(m.id),
        }, m.label))),
        h('div', { style: S.grid }, chips.map((c) => h('button', {
          key: c.label, style: S.card,
          onClick: async () => {
            const ok = await copyText(c.prompt);
            toast(ok ? `已复制「${c.label}」提示词，粘贴到输入框即可` : '复制失败，请手动选择');
          },
        },
          h('div', { style: S.cardTitle }, c.label),
          h('div', { style: S.cardDesc }, c.prompt.slice(0, 48) + '…'),
        ))),
        h('div', { style: S.sectionHead },
          h('div', { style: S.sectionTitle }, '也可以直接找专家'),
          h('div', { style: S.sectionSub }, `${counts?.experts ?? 0} 位，按职业分类`),
        ),
        h('div', { style: S.cardDesc }, '切到「专家」页，点「召唤」会把该专家的开场提示词复制到剪贴板。'),
      );
    }

    /* ------------------------------ 专家 ------------------------------ */

    function Experts({ toast }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState('');
      const [cat, setCat] = useState('all');
      const [q, setQ] = useState('');
      const [limit, setLimit] = useState(48);

      useEffect(() => {
        let alive = true;
        getJson(API.experts)
          .then((d) => { if (alive) setData(d); })
          .catch((e) => { if (alive) setErr(e.message); });
        return () => { alive = false; };
      }, []);

      const cats = data?.categories ?? [];
      const experts = data?.experts ?? [];
      const filtered = useMemo(() => {
        const term = q.trim().toLowerCase();
        return experts.filter((e) => {
          if (cat !== 'all' && e.cat !== cat) return false;
          if (!term) return true;
          return `${e.name} ${e.profession} ${e.desc} ${(e.tags ?? []).join(' ')}`.toLowerCase().includes(term);
        });
      }, [experts, cat, q]);

      if (err) return h('div', { style: S.err }, `专家目录读取失败：${err}。先跑 node tools/import-workbuddy.mjs。`);
      if (!data) return h('div', { style: S.empty }, '读取专家目录…');

      const topCats = cats.slice(0, 6);
      return h('div', null,
        h('div', { style: S.catRow }, topCats.map((c, i) => h('div', {
          key: c.id, style: S.catCard(i), onClick: () => { setCat(c.id); setLimit(48); },
        },
          h('div', { style: S.catName }, c.name),
          h('div', { style: S.catLine }, `${c.count} 位专家`),
          h('div', { style: S.catLine }, experts.filter((e) => e.cat === c.id).slice(0, 2).map((e) => e.name).join(' · ')),
        ))),
        h('div', { style: S.sectionHead },
          h('div', { style: S.sectionTitle }, '专家'),
          h('div', { style: S.sectionSub }, `${filtered.length} 位`),
        ),
        h('div', { style: S.chipRow },
          h('button', { style: S.filter(cat === 'all'), onClick: () => { setCat('all'); setLimit(48); } }, '全部'),
          cats.map((c) => h('button', {
            key: c.id, style: S.filter(cat === c.id), onClick: () => { setCat(c.id); setLimit(48); },
          }, `${c.name} ${c.count}`)),
        ),
        h('input', {
          style: { ...S.input, marginBottom: 10 }, value: q, placeholder: '搜索专家（职业 / 标签 / 描述）',
          onChange: (e) => { setQ(e.target.value); setLimit(48); },
        }),
        h('div', { style: S.grid }, filtered.slice(0, limit).map((e) => h('div', { key: e.id, style: S.expertCard },
          h('div', { style: S.avatar(colorOf(e.cat || e.id)) }, initial(e.name)),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { display: 'flex', alignItems: 'baseline' } },
              h('span', { style: S.eName }, e.name),
              h('span', { style: S.eProf }, e.profession),
            ),
            h('div', { style: S.eDesc }, e.desc),
            h('div', { style: S.tagRow }, (e.tags ?? []).slice(0, 3).map((t) => h('span', { key: t, style: S.tagMini }, t))),
            h('div', { style: { marginTop: 7 } },
              h('button', {
                style: S.btn(true),
                onClick: async () => {
                  const ok = await copyText(e.init || `请以「${e.profession || e.name}」的视角帮我分析：`);
                  toast(ok ? `已复制「${e.name}」的开场提示词` : '复制失败，请手动选择');
                },
              }, '召唤'),
            ),
          ),
        ))),
        filtered.length > limit
          ? h('div', { style: { textAlign: 'center', marginTop: 12 } },
            h('button', { style: S.btn(false), onClick: () => setLimit(limit + 48) }, `再显示 48 位（还有 ${filtered.length - limit}）`))
          : null,
      );
    }

    /* ------------------------------ 技能 ------------------------------ */

    function Skills({ index, onReload, toast }) {
      const [q, setQ] = useState('');
      const [busy, setBusy] = useState('');
      const [limit, setLimit] = useState(60);

      const all = index?.skills ?? [];
      const wb = useMemo(() => all.filter((s) => s.source === 'workbuddy'), [all]);
      const list = useMemo(() => {
        const term = q.trim().toLowerCase();
        const filtered = term
          ? all.filter((s) => `${s.name} ${s.description ?? ''} ${s.whenToUse ?? ''}`.toLowerCase().includes(term))
          : all;
        return filtered.slice(0, limit);
      }, [all, q, limit]);

      const act = async (name, action) => {
        setBusy(name);
        try {
          await post(action, { name });
          await onReload();
          toast(action === 'install-skill' ? `已加载 ${name}` : `已卸载 ${name}`);
        } catch (e) { toast(`失败：${e.message}`); } finally { setBusy(''); }
      };

      const row = (s) => h('div', { key: `${s.name}:${s.path}`, style: S.row },
        h('div', { style: S.rowMain },
          h('div', { style: S.rowTitle },
            h('span', null, s.name),
            h('span', { style: S.tag(s.installed) }, s.installed ? '已加载' : '未加载'),
            s.source === 'workbuddy' ? h('span', { style: S.tag(false) }, 'WB') : null,
          ),
          s.description ? h('div', { style: S.desc }, s.description) : null,
        ),
        h('button', {
          style: S.btn(!s.installed), disabled: busy === s.name,
          onClick: () => act(s.name, s.installed ? 'remove-skill' : 'install-skill'),
        }, busy === s.name ? '…' : (s.installed ? '卸载' : '加载')),
      );

      return h('div', null,
        wb.length > 0 ? h('div', null,
          h('div', { style: S.sectionHead },
            h('div', { style: S.sectionTitle }, '来自 WorkBuddy 的技能'),
            h('div', { style: S.sectionSub }, `${wb.length} 个，可直接装进 DSH`),
          ),
          wb.slice(0, 4).map(row),
        ) : null,
        h('div', { style: S.sectionHead },
          h('div', { style: S.sectionTitle }, '全部技能'),
          h('div', { style: S.sectionSub }, `${all.length} 个`),
        ),
        h('input', {
          style: { ...S.input, marginBottom: 10 }, value: q, placeholder: '搜索技能（名字 / 描述 / 适用场景）',
          onChange: (e) => { setQ(e.target.value); setLimit(60); },
        }),
        list.length === 0 ? h('div', { style: S.empty }, '没有匹配项') : list.map(row),
        all.length > limit
          ? h('div', { style: { textAlign: 'center', marginTop: 12 } },
            h('button', { style: S.btn(false), onClick: () => setLimit(limit + 60) }, `再显示 60 个（还有 ${all.length - limit}）`))
          : null,
      );
    }

    /* ------------------------------ 连接器 ------------------------------ */

    function Connectors({ index, onReload, toast }) {
      const [busy, setBusy] = useState('');
      const list = index?.mcp ?? [];
      const act = async (name) => {
        setBusy(name);
        try { await post('toggle-mcp', { name }); await onReload(); toast(`已切换 ${name}`); }
        catch (e) { toast(`失败：${e.message}`); } finally { setBusy(''); }
      };
      if (list.length === 0) {
        return h('div', { style: S.empty }, '还没有配置 MCP 连接器。把 data/mcp-servers.example.json 复制到 ~/.dsh/state/capability-pack/mcp-servers.json 再刷新。');
      }
      return h('div', null,
        h('div', { style: { ...S.cardDesc, marginBottom: 8 } }, '连接器默认不启动进程：模型调用 mcp 工具时才拉起，空闲自动回收。'),
        list.map((s) => h('div', { key: s.name, style: S.row },
          h('div', { style: S.avatar(colorOf(s.name)) }, '⚡'),
          h('div', { style: S.rowMain },
            h('div', { style: S.rowTitle },
              h('span', null, s.name),
              h('span', { style: S.tag(s.enabled !== false) }, s.enabled === false ? '已停用' : '已启用'),
              h('span', { style: { fontSize: 10.5, color: C.muted } }, s.transport),
            ),
            s.description ? h('div', { style: S.desc }, s.description) : null,
          ),
          h('button', { style: S.btn(s.enabled === false), disabled: busy === s.name, onClick: () => act(s.name) },
            busy === s.name ? '…' : (s.enabled === false ? '启用' : '停用')),
        )),
      );
    }

    /* ------------------------------ 定时 ------------------------------ */

    function Schedule({ toast }) {
      return h('div', null,
        h('div', { style: { ...S.cardDesc, marginBottom: 10 } },
          'DSH 的定时任务由模型工具 schedule_create 创建。点一张卡片会复制一段指令，粘进输入框即可让它建好。'),
        h('div', { style: S.grid }, SCHEDULE_TEMPLATES.map((t) => h('button', {
          key: t.title, style: S.card,
          onClick: async () => {
            const ok = await copyText(t.prompt);
            toast(ok ? `已复制「${t.title}」指令` : '复制失败，请手动选择');
          },
        },
          h('div', { style: S.cardTitle }, t.title),
          h('div', { style: S.cardDesc }, t.desc),
        ))),
      );
    }

    /* ------------------------------ 资料 ------------------------------ */

    function Files({ toast }) {
      const [root, setRoot] = useState('');
      const [entries, setEntries] = useState([]);
      const [dir, setDir] = useState('.');
      const [preview, setPreview] = useState(null);
      const [err, setErr] = useState('');
      const [loading, setLoading] = useState(false);

      const load = useCallback(async (target = '.') => {
        setLoading(true); setErr('');
        try {
          const data = await getJson(`${API.files}?dir=${encodeURIComponent(target)}`);
          setRoot(data.root); setDir(data.dir ?? '.'); setEntries(data.entries ?? []); setPreview(null);
        } catch (e) { setErr(e.message); } finally { setLoading(false); }
      }, []);

      useEffect(() => { load('.'); }, [load]);

      const open = async (name) => {
        const rel = dir === '.' || dir === '' ? name : `${dir}/${name}`;
        try {
          const data = await getJson(`${API.file}?path=${encodeURIComponent(rel)}`);
          setPreview({ path: rel, bytes: data.bytes, text: data.text });
        } catch (e) { toast(`打不开：${e.message}`); }
      };

      return h('div', null,
        h('div', { style: { display: 'flex', gap: 6, marginBottom: 8 } },
          h('input', { style: S.input, value: root, readOnly: true, title: '资料库根目录' }),
          h('button', { style: S.btn(false), onClick: () => load(dir) }, loading ? '…' : '刷新'),
          dir !== '.' ? h('button', { style: S.btn(false), onClick: () => load('.') }, '根目录') : null,
        ),
        err ? h('div', { style: S.err }, err) : null,
        h('div', { style: S.filesWrap },
          h('div', { style: S.fileList },
            entries.length === 0 ? h('div', { style: S.empty }, '空目录') : entries.map((e) => h('div', {
              key: e.name, style: S.fileRow(preview?.path === e.name),
              onClick: () => (e.type === 'dir' ? load(dir === '.' ? e.name : `${dir}/${e.name}`) : open(e.name)),
              title: e.name,
            },
              h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, `${e.type === 'dir' ? '📁' : '📄'} ${e.name}`),
              h('span', { style: { fontSize: 10.5, color: C.muted, flex: '0 0 auto' } }, e.type === 'dir' ? '' : `${Math.max(1, Math.round((e.size ?? 0) / 1024))}K`),
            )),
          ),
          h('div', null, preview
            ? h('div', null,
              h('div', { style: { fontSize: 11.5, color: C.muted, marginBottom: 6 } }, `${preview.path} · ${preview.bytes} 字节`),
              h('pre', { style: S.pre }, preview.text.slice(0, 20000)))
            : h('div', { style: S.empty }, '点左侧文件看内容（文本，最多 200KB）')),
        ),
      );
    }

    /* ------------------------------ 面板 ------------------------------ */

    function Panel({ onClose }) {
      const [tab, setTab] = useState('home');
      const [index, setIndex] = useState(null);
      const [error, setError] = useState('');
      const [loading, setLoading] = useState(true);
      const [toastMsg, setToastMsg] = useState('');
      const toastTimer = useRef(null);

      const toast = useCallback((msg) => {
        setToastMsg(msg);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToastMsg(''), 2600);
      }, []);

      const reload = useCallback(async () => {
        setLoading(true);
        try { setIndex(await getJson(`${API.index}?t=${Date.now()}`)); setError(''); }
        catch (e) { setError(e.message); }
        finally { setLoading(false); }
      }, []);

      useEffect(() => { reload(); }, [reload]);
      useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
      useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [onClose]);

      const tabs = [
        ['home', '首页'], ['experts', '专家'], ['skills', '技能'],
        ['connectors', '连接器'], ['schedule', '定时'], ['files', '资料'],
      ];

      const counts = index?.counts ?? {};
      const body = error
        ? h('div', { style: S.err }, `能力索引读取失败：${error}。确认 Host 插件已启用，或运行 tools/build-index.mjs。`)
        : loading && !index
          ? h('div', { style: S.empty }, '读取中…')
          : tab === 'home' ? h(Home, { toast, counts })
            : tab === 'experts' ? h(Experts, { toast })
              : tab === 'skills' ? h(Skills, { index, onReload: reload, toast })
                : tab === 'connectors' ? h(Connectors, { index, onReload: reload, toast })
                  : tab === 'schedule' ? h(Schedule, { toast })
                    : h(Files, { toast });

      return h('div', { style: S.panel, role: 'dialog', 'aria-label': '工作台' },
        h('div', { style: S.head },
          h('div', { style: S.title }, '工作台'),
          h('button', { style: S.iconBtn, title: '刷新', onClick: reload }, '↻'),
          h('button', { style: S.iconBtn, title: '关闭', onClick: onClose }, '✕'),
        ),
        h('div', { style: S.tabs }, tabs.map(([id, label]) => h('button', { key: id, style: S.tab(tab === id), onClick: () => setTab(id) }, label))),
        h('div', { style: S.body }, body),
        h('div', { style: S.footer },
          h('span', null, `技能 ${counts.installed ?? 0}/${counts.skills ?? 0}`),
          h('span', null, `专家 ${counts.experts ?? 0}`),
          h('span', null, `连接器 ${counts.mcpEnabled ?? 0}/${counts.mcp ?? 0}`),
          h('span', { style: { marginLeft: 'auto' } }, '按需加载 · 未调用不占上下文'),
        ),
        toastMsg ? h('div', { style: S.toast }, toastMsg) : null,
      );
    }

    function Launcher() {
      const [open, setOpen] = useState(false);
      const [label, setLabel] = useState('');
      useEffect(() => {
        let alive = true;
        getJson(`${API.index}?t=${Date.now()}`)
          .then((d) => { if (alive && d?.counts) setLabel(`${d.counts.installed}/${d.counts.skills}`); })
          .catch(() => {});
        return () => { alive = false; };
      }, []);
      return h(React.Fragment, null,
        h('button', {
          style: S.chip, title: '工作台：首页 / 专家 / 技能 / 连接器 / 定时 / 资料',
          onClick: () => setOpen((v) => !v),
        },
          h('span', { style: S.dot }),
          h('span', null, '工作台'),
          label ? h('span', { style: { opacity: 0.6 } }, label) : null,
        ),
        open ? h(Panel, { onClose: () => setOpen(false) }) : null,
      );
    }

    class Boundary extends React.Component {
      constructor(props) { super(props); this.state = { failed: false }; }
      static getDerivedStateFromError() { return { failed: true }; }
      componentDidCatch(err) { try { console.warn('[capability-pack] UI error', err); } catch { /* ignore */ } }
      render() { return this.state.failed ? null : this.props.children; }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        try {
          ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
            name: 'conversation.composer.dock',
            id: 'dsh-capability-pack',
            order: 40,
          }, () => h(Boundary, null, h(Launcher))));
        } catch (error) {
          try { console.warn('[capability-pack] slot 注册失败', error); } catch { /* ignore */ }
        }
      },
    };
  },
});
