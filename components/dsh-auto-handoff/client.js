/**
 * DSH Auto Handoff.
 * After DSH built-in compaction completes at 85% context usage, this client
 * plugin creates a fresh session, opens it, and sends a continuation prompt
 * built from the compaction summary so the task keeps running.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-auto-handoff',
  factory(require) {
    const MARK = '[自动续接]'
    /** Local model providers: a session that reaches its token limit stops; the user summarizes and starts the next task manually. */
    const LOCAL_PROVIDER = /^(strata-local|polyserve|expert-local|lmstudio|local-ai|ollama)/i

    function latestRoute(events) {
      for (let i = events.length - 1; i >= 0; i--) {
        const event = events[i]
        if (!event || !event.data) continue
        if (event.type === 'request/context' && typeof event.data.provider === 'string') {
          return { provider: event.data.provider, model: event.data.model }
        }
        if (event.type === 'request/header') {
          const config = event.data.header && event.data.header.config
          if (config && typeof config.provider === 'string') return { provider: config.provider, model: config.model }
        }
        if (event.type === 'assistant/message') {
          const source = event.data.message && event.data.message.source
          if (source && typeof source.provider === 'string') return { provider: source.provider, model: source.model }
        }
      }
      return null
    }

    function blocksText(content) {
      if (!Array.isArray(content)) return ''
      return content
        .filter(block => block && block.type === 'text' && typeof block.text === 'string')
        .map(block => block.text)
        .join('\n\n')
        .trim()
    }

    function truncate(text, max) {
      const value = String(text || '').trim()
      if (value.length <= max) return value
      return value.slice(0, Math.max(0, max - 1)).replace(/\s+\S*$/, '') + '…'
    }

    function activeSessionId() {
      const card = document.querySelector('[data-composer-card][data-composer-session]')
      return card ? card.getAttribute('data-composer-session') : null
    }

    function sidebarRow(sessionId) {
      try {
        const nodes = Array.from(document.querySelectorAll("[role=treeitem]"))
        return nodes.find(function (node) { return node.getAttribute("data-row-key") === "session:" + sessionId }) || null
      } catch (_error) { return null }
    }

    function revealInSidebar(sessionId, nextTitle) {
      try {
        let row = sidebarRow(sessionId)
        if (!row) {
          const nodes = Array.from(document.querySelectorAll("[role=treeitem]"))
          row = nodes.find(function (node) { return String(node.textContent || "").replace(/\s+/g, " ").indexOf(nextTitle) >= 0 }) || null
        }
        if (!row) return false
        row.click()
        return true
      } catch (_error) { return false }
    }

    function openContinuation(ctx, sessionId, nextTitle) {
      let nav
      try { nav = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : undefined } catch (_error) {}
      if (!nav) { try { nav = ctx.uiWorkspace } catch (_error) {} }
      if (nav && typeof nav.openSession === "function") {
        try { nav.openSession(sessionId); return "nav" } catch (_error) {}
      }
      return revealInSidebar(sessionId, nextTitle) ? "sidebar" : "none"
    }

    function findContinuation(ctx, nextTitle, cwd, sourceSessionId) {
      try {
        const state = ctx.sessions.list && typeof ctx.sessions.list.getSnapshot === "function" ? ctx.sessions.list.getSnapshot() : undefined
        const byId = state && state.byId ? state.byId : {}
        const now = Date.now()
        const hits = Object.keys(byId).map(function (key) { return byId[key] }).filter(function (row) {
          if (!row || row.id === sourceSessionId) return false
          const label = row.displayTitle || row.title || ""
          if (label !== nextTitle) return false
          if (cwd && row.cwd && row.cwd !== cwd) return false
          const age = now - Number(row.updatedAt || 0)
          return age >= 0 && age < 120000
        })
        hits.sort(function (a, b) { return Number(b.updatedAt || 0) - Number(a.updatedAt || 0) })
        return hits.length ? hits[0].id : null
      } catch (_error) { return null }
    }

    function createController(ctx) {
      let stopped = false
      let busy = false
      let timer = null
      function bindingOf(sessionId) {
        try {
          if (typeof ctx.sessions.binding === 'function') return ctx.sessions.binding(sessionId)
        } catch (_error) {}
        return undefined
      }
      async function handoff(sessionId, events, endEvent) {
        const route = latestRoute(events)
        if (route && LOCAL_PROVIDER.test(route.provider)) {
          console.info('[dsh-auto-handoff] local-model session: manual summary/new task only, skip', sessionId, route.provider, route.model)
          return
        }
        const compactionId = endEvent.data ? endEvent.data.compactionId : undefined
        const summaryEvent = [...events].reverse().find(event => event.type === 'compaction/summary'
          && event.data && event.data.compactionId === compactionId)
        let summary = summaryEvent ? blocksText(summaryEvent.data.summary) : ''
        if (!summary) {
          const fallbackMessages = events
            .filter(event => event.type === 'assistant/message')
            .map(event => blocksText(event.data && event.data.message && event.data.message.content))
            .filter(Boolean)
          summary = truncate(fallbackMessages[fallbackMessages.length - 1] || '', 6000)
        }
        if (!summary) return
        busy = true
        try {
          const lastUserEvent = [...events].reverse().find(event => event.type === 'user/message'
            && event.data && (!event.data.source || event.data.source.kind === 'user')
            && blocksText(event.data.content))
          const lastUser = lastUserEvent ? truncate(blocksText(lastUserEvent.data.content), 2500) : ''
          const listState = ctx.sessions.list.getSnapshot()
          const sourceSummary = listState && listState.byId ? listState.byId[sessionId] : undefined
          const title = (sourceSummary && (sourceSummary.displayTitle || sourceSummary.title)) || sessionId
          const workspaces = ctx.get('workspaces')
          const workspaceState = workspaces && workspaces.list ? workspaces.list.getSnapshot() : undefined
          const workspace = workspaceState && Array.isArray(workspaceState.items)
            ? workspaceState.items.find(item => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
            : undefined
          const createOptions = {}
          if (workspace && workspace.workspaceId) createOptions.workspaceId = workspace.workspaceId
          else if (sourceSummary && sourceSummary.cwd) createOptions.cwd = sourceSummary.cwd
          const preset = sourceSummary && sourceSummary.projectionValues && sourceSummary.projectionValues.agentPreset
          if (typeof preset === 'string' && preset) createOptions.agentPreset = preset
          const continueTitle = MARK + " " + truncate(title, 40)
          const existing = findContinuation(ctx, continueTitle, sourceSummary && sourceSummary.cwd, sessionId)
          if (existing) {
            const shown = openContinuation(ctx, existing, continueTitle)
            console.info("[dsh-auto-handoff] reusing continuation session", existing, shown)
            return
          }
          const newSessionId = await ctx.sessions.create(createOptions)
          const nextRef = ctx.sessions.retain(newSessionId, {
            source: 'autoHandoff',
            facets: { conversation: true },
            connection: true,
          })
          await nextRef.ready
          try {
            const nextBinding = nextRef.binding || bindingOf(newSessionId)
            const nextSession = nextBinding && nextBinding.session
            if (!nextSession) return
            const nextTitle = MARK + " " + truncate(title, 40)
            try { await nextSession.rename(nextTitle) } catch (_error) {}
            const prompt = [
              MARK + ' 上一段会话的上下文已达到模型窗口的 85%，DeepSeek Harness 已自动完成压缩总结。请在新会话中继续完成原任务。',
              '要求：不要重复已完成的工作；先核对当前工作区状态与已有成果，直接推进剩余任务；如任务已完成，请给出最终结论。',
              '',
              '## 上一段会话的压缩总结',
              summary,
              ...(lastUser ? ['', '## 最近一次用户请求', lastUser] : []),
            ].join('\n')
            const result = await nextSession.prompt([{ type: 'text', text: prompt }], 'queue')
            if (!result || result.ok !== true) {
              try {
                const conversation = ctx.get('conversation')
                const scope = typeof ctx.sessions.scope === 'function' ? ctx.sessions.scope(newSessionId) : undefined
                const input = conversation && conversation.input && scope ? conversation.input.for(scope) : null
                if (input && typeof input.setDraft === 'function') input.setDraft(prompt)
              } catch (_error) {}
            }
            const revealed = openContinuation(ctx, newSessionId, nextTitle)
            console.info("[dsh-auto-handoff] continuation session ready", newSessionId, revealed)
          } finally {
            setTimeout(() => { try { nextRef.release() } catch (_error) {} }, 15000)
          }
        } catch (error) {
          console.warn('[dsh-auto-handoff] handoff failed', error)
        } finally {
          busy = false
        }
      }
      const processing = new Set()
      async function tryHandoff() {
        if (busy || stopped) return
        const sessionId = activeSessionId()
        if (!sessionId) return
        const binding = bindingOf(sessionId)
        if (!binding) return
        const eventWindow = binding.eventSource && binding.eventSource.getSnapshot ? binding.eventSource.getSnapshot() : undefined
        if (!eventWindow || !Array.isArray(eventWindow.entries)) return
        const events = eventWindow.entries
          .filter(entry => entry && entry.type === 'event' && entry.event)
          .map(entry => entry.event)
          .sort((a, b) => (a.seq || 0) - (b.seq || 0))
        const endEvent = [...events].reverse().find(event => event.type === 'compaction/end' && !(event.data && event.data.error))
        if (!endEvent) return
        const key = sessionId + '::' + ((endEvent.data && endEvent.data.compactionId) || endEvent.seq)
        if (processing.has(key)) return
        processing.add(key)
        await handoff(sessionId, events, endEvent)
      }
      timer = setInterval(() => { void tryHandoff() }, 1200)
      void tryHandoff()
      return () => { stopped = true; if (timer) clearInterval(timer) }
    }

    return {
      inject: ['slots', 'sessions', 'uiWorkspace'],
      apply(ctx) {
        ctx.effect(() => createController(ctx))
      },
    }
  },
})
