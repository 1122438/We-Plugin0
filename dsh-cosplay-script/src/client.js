/**
 * dsh-cosplay-script — 浏览器侧（dsh.client 声明，包入口 dsh-cosplay-script/client）。
 *
 * 改造版（v2.0.0）。设置页「会话剧本」承载：
 *   - 总开关；
 *   - 会话绑定；
 *   - 角色库：新建 / 编辑 / 删除；
 *   - 编辑器：小卡固定字段 / 大卡自由正文 / 每张卡独立扮演提示词；
 *   - 会话标题栏 / 新会话页的角色选择器。
 *
 * 数据通道：插件自有的 typert Remote 命名空间 `cosplay`。
 * 0.2.x 的三条硬约束（依据 dsh-api-gateway / dsh-typert-registry / dsh-client-modules
 * 的实现，勿凭 0.1.x 记忆修改）：
 *   1. 描述符的**参数** codec 必须是 `strict` 且带 `typeSymbol` 与 `create` 工厂，
 *      否则客户端 `requireStrictInputs` 会让 `$mount` 抛错；result 可用 `src-json`。
 *   2. 挂载必须由 async `apply` 自身 await 并 return disposer；**不要**包在
 *      `ctx.effect(async () => ...)` 里 —— 那里抛出的 rejection 会被 cordis 静默吞掉。
 *   3. 挂载后用 `ctx.get()` 取命名空间服务（0.4 为 `remote:cosplay`，0.3 为 `remote.cosplay`）；
 *      **不要** inject 这类关联键：0.4 已把点号改为冒号，旧点号只是过渡兼容，
 *      且自挂自取会自依赖死锁。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cosplay-script',
  factory: (require) => {
    const React = require('react')
    const { useSyncExternalStore, useState, useCallback, useEffect, useRef, useMemo } = React


    const styles = {
      page: { display: 'flex', flexDirection: 'column', gap: '12px', padding: '4px 0', maxWidth: '860px', margin: '0 auto', width: '100%', boxSizing: 'border-box' },
      card: { border: '1px solid var(--dsw-alias-border-strong, rgba(128,128,128,.3))', borderRadius: '12px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px' },
      row: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      title: { fontSize: '15px', fontWeight: 600 },
      subTitle: { fontSize: '13px', fontWeight: 600, opacity: 0.9 },
      hint: { fontSize: '13px', opacity: 0.72, lineHeight: '1.6' },
      switchTrack: { display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer' },
      switchBox: { width: '38px', height: '22px', borderRadius: '11px', position: 'relative', transition: 'background .15s', background: 'var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.35))' },
      switchKnob: { width: '16px', height: '16px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: '3px', transition: 'left .15s' },
      button: { border: '1px solid var(--dsw-alias-border-strong, rgba(128,128,128,.3))', background: 'transparent', color: 'inherit', borderRadius: '8px', padding: '4px 10px', fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit' },
      buttonPrimary: { border: 'none', background: 'var(--dsw-specific-accent, #4d6bfe)', color: '#fff', borderRadius: '8px', padding: '5px 12px', fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit' },
      buttonDanger: { border: '1px solid rgba(239,68,68,.5)', background: 'transparent', color: 'rgb(239,68,68)', borderRadius: '8px', padding: '4px 10px', fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit' },
      buttonAmber: { border: 'none', background: '#f59e0b', color: '#231a05', borderRadius: '8px', padding: '5px 12px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' },
      input: { background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08))', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.3))', borderRadius: '8px', padding: '5px 8px', color: 'var(--dsw-alias-label-primary, inherit)', fontSize: '13px', fontFamily: 'inherit', flex: 1, minWidth: '160px' },
      select: { background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08))', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.3))', borderRadius: '8px', padding: '5px 8px', color: 'var(--dsw-alias-label-primary, inherit)', fontSize: '13px', fontFamily: 'inherit', flex: 1, minWidth: '220px' },
      textarea: { background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08))', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.3))', borderRadius: '8px', padding: '6px 8px', color: 'var(--dsw-alias-label-primary, inherit)', fontSize: '13px', fontFamily: 'inherit', width: '100%', minHeight: '72px', resize: 'vertical', overflowY: 'auto', lineHeight: '1.5', boxSizing: 'border-box' },
      fieldBox: { border: '1px solid var(--dsw-alias-border-strong, rgba(128,128,128,.22))', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' },
      badge: { fontSize: '12px', padding: '1px 8px', borderRadius: '99px', background: 'var(--dsw-specific-accent, #4d6bfe)', color: '#fff' },
      label: { fontSize: '12px', opacity: 0.6, minWidth: '64px' },
      iconBtn: { border: '1px solid var(--dsw-alias-border-strong, rgba(128,128,128,.3))', background: 'transparent', color: 'inherit', borderRadius: '6px', padding: '1px 7px', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit', lineHeight: '18px' },
      sectionTitle: { fontSize: '14px', fontWeight: 650, letterSpacing: '.01em' },
      fieldLabel: { fontSize: '12px', fontWeight: 600, opacity: 0.82 },
      fieldHint: { fontSize: '11px', lineHeight: '1.55', opacity: 0.58 },
      typeRow: { display: 'inline-flex', gap: '4px', padding: '3px', borderRadius: '9px', background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08))', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2))' },
      typeActive: { border: 'none', background: 'var(--dsw-specific-accent, #4d6bfe)', color: '#fff', borderRadius: '7px', padding: '4px 11px', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' },
      typeIdle: { border: 'none', background: 'transparent', color: 'inherit', opacity: 0.68, borderRadius: '7px', padding: '4px 11px', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' },
      roleItem: { border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2))', borderRadius: '10px', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '4px', background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.06))' },
      roleMain: { display: 'flex', alignItems: 'center', gap: '8px', width: '100%' },
      roleMeta: { fontSize: '11px', opacity: 0.58, flex: 1 },
      roleInfo: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: 0 },
      roleName: { fontWeight: 500, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      roleAccent: { width: '32px', height: '32px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', flex: '0 0 32px', fontWeight: 650 },
      roleActions: { display: 'flex', gap: '6px', justifyContent: 'flex-end', width: '100%' },
      roleTabs: { display: 'inline-flex', gap: '3px', padding: '3px', borderRadius: '9px', background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08))', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2))' },
      roleGroupTitle: { fontSize: '11px', fontWeight: 600, opacity: 0.52, marginTop: '6px' },
      roleList: { display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto', paddingRight: '6px', overscrollBehavior: 'contain', scrollbarGutter: 'stable', scrollbarWidth: 'thin' },
      empty: { fontSize: '13px', opacity: 0.55, padding: '6px 0' },
      promptBox: { border: '1px dashed var(--dsw-alias-border-strong, rgba(128,128,128,.35))', borderRadius: '10px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '7px', background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.035))' },
      saveBar: { display: 'flex', alignItems: 'center', gap: '10px', paddingTop: '4px' },
      previewBox: { border: '1px dashed var(--dsw-alias-border-strong, rgba(128,128,128,.35))', borderRadius: '10px', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px' },
      previewSummary: { cursor: 'pointer', fontSize: '12px', fontWeight: 600, opacity: 0.82, userSelect: 'none' },
      previewPre: { margin: '2px 0 0', padding: '8px', background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08))', borderRadius: '8px', fontSize: '11px', lineHeight: '1.55', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '320px', overflow: 'auto', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace' },
    }

    // ── typert Remote 描述符 ──────────────────────────────────────────────────
    const strictCodec = (typeSymbol) => ({ mode: 'strict', typeSymbol, create: () => ({}) })
    const resultCodec = (typeSymbol) => ({ mode: 'src-json', typeSymbol })
    const p = (name) => ({ name, wire: name, source: 'json', codec: strictCodec(`dsh-cosplay-script#${name}`) })
    const COSPLAY_INVOCATIONS = [
      { id: 'dsh-cosplay-script#cosplay/getState', service: 'cosplay', namespace: 'cosplay', method: 'getState', invocation: { kind: 'direct' }, parameters: [], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/listSessions', service: 'cosplay', namespace: 'cosplay', method: 'listSessions', invocation: { kind: 'direct' }, parameters: [], result: resultCodec('dsh-cosplay-script#SessionList') },
      { id: 'dsh-cosplay-script#cosplay/upsertRole', service: 'cosplay', namespace: 'cosplay', method: 'upsertRole', invocation: { kind: 'direct' }, parameters: [p('card')], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/removeRole', service: 'cosplay', namespace: 'cosplay', method: 'removeRole', invocation: { kind: 'direct' }, parameters: [p('id')], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/setEnabled', service: 'cosplay', namespace: 'cosplay', method: 'setEnabled', invocation: { kind: 'direct' }, parameters: [p('enabled')], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/setSessionRole', service: 'cosplay', namespace: 'cosplay', method: 'setSessionRole', invocation: { kind: 'direct' }, parameters: [p('sessionId'), p('roleId')], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/setSessionEnabled', service: 'cosplay', namespace: 'cosplay', method: 'setSessionEnabled', invocation: { kind: 'direct' }, parameters: [p('sessionId'), p('enabled')], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/bindSession', service: 'cosplay', namespace: 'cosplay', method: 'bindSession', invocation: { kind: 'direct' }, parameters: [p('sessionId'), p('roleId'), p('enabled')], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/clearSession', service: 'cosplay', namespace: 'cosplay', method: 'clearSession', invocation: { kind: 'direct' }, parameters: [p('sessionId')], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/preview', service: 'cosplay', namespace: 'cosplay', method: 'preview', invocation: { kind: 'direct' }, parameters: [p('roleId'), p('sampleText'), p('sessionId')], result: resultCodec('dsh-cosplay-script#Preview') },
      { id: 'dsh-cosplay-script#cosplay/setSessionNote', service: 'cosplay', namespace: 'cosplay', method: 'setSessionNote', invocation: { kind: 'direct' }, parameters: [p('sessionId'), p('note')], result: resultCodec('dsh-cosplay-script#CosplayState') },
      { id: 'dsh-cosplay-script#cosplay/setSessionNoteEvery', service: 'cosplay', namespace: 'cosplay', method: 'setSessionNoteEvery', invocation: { kind: 'direct' }, parameters: [p('sessionId'), p('every')], result: resultCodec('dsh-cosplay-script#CosplayState') },
    ]
    const COSPLAY_REMOTE = { package: 'dsh-cosplay-script', descriptors: COSPLAY_INVOCATIONS }

    function createCosplayStore(getRemote) {
      let snapshot = { status: 'loading', value: undefined }
      const listeners = new Set()
      const emit = () => { for (const l of [...listeners]) l() }
      const settle = (next) => { snapshot = next; emit() }
      const call = async (fn) => {
        const remote = getRemote()
        if (remote === undefined) {
          settle({ status: 'unavailable', value: undefined, error: 'cosplay Remote 未挂载' })
          return undefined
        }
        try { return await fn(remote) } catch (error) {
          settle({ status: 'unavailable', value: undefined, error: String(error && error.message ? error.message : error) })
          return undefined
        }
      }
      return {
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
        getSnapshot: () => snapshot,
        fail(error) {
          settle({ status: 'unavailable', value: undefined, error: String(error && error.message ? error.message : error) })
        },
        async load() {
          const res = await call((r) => r.getState())
          if (res === undefined) return
          if (res.ok) settle({ status: 'ready', value: res.value })
          else settle({ status: 'unavailable', value: undefined, error: res.error?.message ?? '读取失败' })
        },
        async mutate(fn) {
          const res = await call(fn)
          if (res === undefined) {
            // 传输失败 / 远端未挂载：call() 已把快照标成 unavailable。
            // 必须抛错，否则调用方会把失败当成成功（提示「已保存」但什么都没写）。
            throw new Error(snapshot.error ?? 'cosplay Remote 不可用')
          }
          if (res.ok) { settle({ status: 'ready', value: res.value }); return res.value }
          throw new Error(res.error?.message ?? '写入失败')
        },
        /**
         * 发起一次调用但**不改写快照**（用于 listSessions 这类只读附属数据，
         * 避免把主状态的 status 打回 loading）。
         * @returns 原始响应对象（含 ok / value / error），或 undefined。
         */
        async callRaw(fn) {
          const remote = getRemote()
          if (remote === undefined) return undefined
          try { return await fn(remote) } catch { return undefined }
        },
      }
    }

    /**
     * 会话列表：走插件自己的 Remote `listSessions`（主机侧调 ctx.sessionQuery）。
     * 拿不到时退化为「手动粘贴 session id」，并显示原因。
     *
     * 常见失败：安装/更新插件后**没重启 DSH** —— 浏览器端（本文件）会随插件包自动
     * 重新加载，但主机端仍在跑旧代码，新加的 Remote 方法没有注册到网关上，
     * 于是请求落到 /api/cosplay/<method> 时得到 HTTP 404。重启即恢复。
     *
     * 列表会缓存一次；新建对话后可点「刷新」或在窗口重新获得焦点时自动重取，
     * 否则下拉里看不到刚建的会话。
     */
    function useSessionOptions(store) {
      const [sessions, setSessions] = useState([])
      const [error, setError] = useState(null)
      const [loaded, setLoaded] = useState(false)
      const [tick, setTick] = useState(0)
      const lastLoadRef = useRef(0)

      useEffect(() => {
        let cancelled = false
        async function load() {
          lastLoadRef.current = Date.now()
          try {
            const res = await store.callRaw((r) => r.listSessions())
            if (cancelled) return
            if (!res) { setError('会话列表接口未就绪，请重启 DSH'); return }
            if (res.ok && res.value && res.value.ok) {
              setSessions(res.value.sessions ?? [])
              setError(null)
            } else {
              const reason = res.value?.reason || res.error?.message || '无法枚举会话'
              setError(/HTTP 404/.test(reason)
                ? '主机端还没有加载新版本（HTTP 404）。请完全退出并重启 DSH 后再打开本页。'
                : reason)
            }
          } catch (e) {
            const msg = String(e && e.message ? e.message : e)
            if (!cancelled) setError(/HTTP 404/.test(msg) ? '主机端还没有加载新版本（HTTP 404）。请完全退出并重启 DSH。' : msg)
          } finally {
            if (!cancelled) setLoaded(true)
          }
        }
        void load()
        return () => { cancelled = true }
      }, [store, tick])

      // 窗口重新获得焦点时静默重取一次；30s 内切来切去不重复读 8 份会话日志。
      useEffect(() => {
        const onFocus = () => {
          if (Date.now() - lastLoadRef.current < 30000) return
          setTick((n) => n + 1)
        }
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
      }, [])

      return { sessions, error, loaded, reload: () => setTick((n) => n + 1) }
    }

    // ⚠ 本 factory 在这里 return：函数声明会被提升，所以 apply 仍能引用下面的组件；
    // 但 `const` / `let` 不会执行 —— 任何组件运行时要用的值都必须定义在这个 return 之前。
    return {
      name: 'cosplay-client',
      inject: ['remote', 'slots'],
      async apply(ctx) {
        let cosplayRemote = undefined
        const unregisters = []
        const store = createCosplayStore(() => cosplayRemote)
        const report = (error) => {
          const message = String(error && error.message ? error.message : error)
          store.fail(`Remote 挂载失败：${message}`)
          console.error('[dsh-cosplay-script] Remote 挂载失败:', message, error)
          return new Error(`COSPLAY_MOUNT_FAILED: ${message}`)
        }
        try {
          const disposeRemote = await ctx.remote.$mount(COSPLAY_REMOTE)
          // 不写任何一代的关联键：0.4 是 `remote:cosplay`，0.3 是 `remote.cosplay`。
          // `$mount` 完成后用 `ctx.get` 直接取命名空间服务，不走已弃用的属性代理。
          const remote = ctx.get('remote:cosplay') ?? ctx.get('remote.cosplay')
          const ui = ctx.inject(['slots'], (child) => {
            if (remote === undefined) throw new Error('the cosplay Remote namespace did not resolve after mount')
            cosplayRemote = remote
            unregisters.push(child.slots.inject('settings.section', () =>
              child.slots.register(
                { name: 'settings.section', id: 'cosplay', order: 60, label: '会话剧本' },
                () => React.createElement(CosplaySectionV4, { store }),
              ),
            ))
            // 会话标题栏：为当前会话直接选角色（解决"新建会话还要回设置页绑定"）。
            unregisters.push(child.slots.inject('conversation.session.header.actions', () =>
              child.slots.register(
                { name: 'conversation.session.header.actions', id: 'cosplay-role-switcher', order: 41 },
                (props) => React.createElement(RoleSwitcher, {
                  key: props?.sessionId,
                  store,
                  sessionId: props?.sessionId,
                }),
              ),
            ))
            // 新会话页：创建前就能选角色。
            unregisters.push(child.slots.inject('conversation.hero.options', () =>
              child.slots.register(
                { name: 'conversation.hero.options', id: 'cosplay-role-hero', order: 41 },
                (props) => React.createElement(RoleSwitcher, {
                  key: props?.sessionId,
                  store,
                  sessionId: props?.sessionId,
                  hero: true,
                }),
              ),
            ))
            void store.load()
          })
          try { await ui } catch (error) {
            await ui.dispose()
            await disposeRemote()
            throw error
          }
          return async () => {
            for (const unregister of unregisters) {
              try { if (typeof unregister === 'function') unregister() } catch { /* ignore */ }
            }
            await ui.dispose()
            await disposeRemote()
          }
        } catch (error) {
          throw report(error)
        }
      },
    }
    // ── v4 编辑器 ────────────────────────────────────────────────────────────
    // 设置页：小卡固定字段 / 大卡自由正文 / 扮演提示词 / 会话绑定。

    function slotsFromRole(role) {
      const slots = role.slots && typeof role.slots === 'object' ? { ...role.slots } : {}
      if (Object.keys(slots).length === 0 && role.core) {
        if (role.core.identity) slots.identity = role.core.identity
        if (role.core.personality) slots.personality = role.core.personality
        if (role.core.voice) slots.voice = role.core.voice
        if (Array.isArray(role.core.rules) && role.core.rules.length > 0) slots.rules = role.core.rules.join('\n')
      }
      return slots
    }

    function emptySmall() {
      return { identity: '', consciousness: '', traits: '', voice: '', userView: '' }
    }

    function makeEmptyForm() {
      return { name: '', kind: 'small', small: emptySmall(), body: '', roleplayPrompt: '' }
    }

    function formFromRole(role) {
      const small = role?.small && typeof role.small === 'object' ? role.small : {}
      return {
        id: role?.id || '',
        name: role?.name || '',
        kind: role?.kind === 'large' ? 'large' : 'small',
        small: {
          identity: typeof small.identity === 'string' ? small.identity : '',
          consciousness: typeof small.consciousness === 'string' ? small.consciousness : '',
          traits: typeof small.traits === 'string' ? small.traits : '',
          voice: typeof small.voice === 'string' ? small.voice : '',
          userView: typeof small.userView === 'string' ? small.userView : '',
        },
        body: typeof role?.body === 'string' ? role.body : '',
        roleplayPrompt: typeof role?.roleplayPrompt === 'string' ? role.roleplayPrompt : '',
      }
    }

    function formSize(form) {
      const small = form.small || {}
      const text = form.kind === 'large'
        ? form.body
        : [small.identity, small.consciousness, small.traits, small.voice, small.userView].join('')
      return String(text || '').length
    }

    function kindColor(kind) {
      return kind === 'large' ? '#f59e0b' : 'var(--dsw-specific-accent, #4d6bfe)'
    }

    function kindSoft(kind) {
      return kind === 'large' ? 'rgba(245,158,11,.16)' : 'rgba(77,107,254,.16)'
    }

    function roleLabel(role) {
      return `${role.name}（${role.kind === 'large' ? '大卡' : '小卡'}）`
    }

    function optionStyle(selected) {
      return selected
        ? { color: '#111827', background: '#bfdbfe' }
        : { color: 'var(--dsw-alias-label-primary, inherit)', background: 'var(--dsw-alias-bg-layer-3, #2b2b2b)' }
    }

    /**
     * 会话内的角色选择器（标题栏 / 新会话页）。
     * 只改当前会话的绑定，不影响其它会话。
     */
    function RoleSwitcher({ store, sessionId, hero }) {
      const h = React.createElement
      const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
      const [busy, setBusy] = useState(false)
      if (!sessionId || snapshot.status !== 'ready') return null
      const value = snapshot.value
      if (!value || value.enabled !== true) return null
      const roles = value.roles || []
      if (roles.length === 0) return null
      const state = value.sessions?.[sessionId] || {}
      const current = state.enabled ? (state.roleId || '') : ''
      const onChange = async (event) => {
        const roleId = event.target.value
        setBusy(true)
        try {
          await store.mutate((remote) => remote.bindSession(sessionId, roleId, Boolean(roleId)))
        } catch (error) {
          console.error('[dsh-cosplay-script] 会话绑定失败:', error)
        } finally {
          setBusy(false)
        }
      }
      return h('label', {
        style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary, inherit)' },
        title: '会话剧本：为当前会话选择角色（只影响这个会话）',
      },
        h('span', null, '🎭 角色'),
        h('select', {
          style: {
            background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08))',
            border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.3))',
            color: 'var(--dsw-alias-label-primary, inherit)',
            borderRadius: '8px',
            padding: '3px 6px',
            fontSize: '12px',
            fontFamily: 'inherit',
            maxWidth: hero ? '140px' : '180px',
          },
          value: current,
          disabled: busy,
          onChange,
        },
          h('option', { value: '', style: optionStyle(current === '') }, '不使用角色卡'),
          roles.map((role) => h('option', { key: role.id, value: role.id, style: optionStyle(role.id === current) }, roleLabel(role))),
        ),
      )
    }

    function SessionBinding({
      states, sessions, roles, sessionId, setSessionId, manualSessionId, setManualSessionId,
      roleId, setRoleId, currentSessionId, currentState, selectedRole, selectedSession, currentRole,
      sessionError, reloadSessions, bindCurrent, busy,
    }) {
      const h = React.createElement
      const sessionRows = Object.entries(states ?? {}).filter(([sid, st]) => st
        && st.roleId
        && roles.some((role) => role.id === st.roleId)
        && (sessions.length === 0 || sessions.some((session) => session.id === sid)))
      return h('div', { style: styles.card },
        h('div', { style: styles.sectionTitle }, '会话绑定'),
        h('div', { style: styles.hint }, '选一个会话，指定角色并开启。只有被开启的会话会带着这张卡。'),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '2px' } },
          h('div', { style: styles.row },
            h('span', { style: styles.fieldLabel }, '会话'),
            sessions.length > 0
              ? h('select', {
                  style: styles.select,
                  value: sessionId,
                  onChange: (event) => { setSessionId(event.target.value); setManualSessionId('') },
                },
                  h('option', { value: '' }, '选择会话…'),
                  sessions.map((session) => h('option', { key: session.id, value: session.id },
                    `${session.title || '新对话'} · ${session.id.slice(0, 12)}…`)),
                )
              : h('input', {
                  style: styles.input,
                  value: manualSessionId,
                  placeholder: '粘贴 session id（会话列表不可用时）',
                  onChange: (event) => { setManualSessionId(event.target.value); setSessionId('') },
                }),
            h('button', { style: styles.button, onClick: reloadSessions }, '刷新'),
          ),
          sessionError ? h('div', { style: { ...styles.fieldHint, color: 'rgb(239,68,68)' } }, sessionError) : null,
          h('div', { style: styles.row },
            h('span', { style: styles.fieldLabel }, '角色'),
            h('select', {
              style: styles.select,
              value: roleId,
              onChange: (event) => setRoleId(event.target.value),
            },
              h('option', { value: '', disabled: true, style: optionStyle(false) }, '— 选择角色 —'),
              roles.map((role) => h('option', { key: role.id, value: role.id, style: optionStyle(role.id === roleId) }, roleLabel(role))),
            ),
            h('button', {
              style: selectedRole?.kind === 'large' ? styles.buttonAmber : styles.buttonPrimary,
              disabled: busy || !currentSessionId || !roleId,
              onClick: () => bindCurrent(roleId, true),
            }, '开启该会话'),
            currentState?.enabled
              ? h('button', { style: styles.button, disabled: busy, onClick: () => bindCurrent(currentState.roleId || roleId, false) }, '关闭')
              : null,
          ),
          currentSessionId
            ? h('div', { style: styles.fieldHint },
                `当前：${selectedSession?.title || currentSessionId} — ${currentState?.enabled ? `已开启 · ${currentRole?.name || '角色已删除'}` : '未开启'}`)
            : h('div', { style: styles.fieldHint }, '还没有选择会话。'),
        ),
        sessionRows.length > 0
          ? h('div', { style: { display: 'flex', flexDirection: 'column', marginTop: '8px' } },
              h('div', { style: { ...styles.fieldLabel, marginBottom: '2px' } }, '已绑定角色的会话'),
              sessionRows.map(([sid, state]) => {
                const role = roles.find((item) => item.id === state.roleId)
                const session = sessions.find((item) => item.id === sid)
                return h('div', {
                  key: sid,
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '7px 2px',
                    borderBottom: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.16))',
                  },
                },
                  h('span', { style: { width: '7px', height: '7px', borderRadius: '50%', flex: '0 0 7px', background: kindColor(role?.kind) } }),
                  h('span', { style: { fontSize: '12px', fontWeight: 500, maxWidth: '110px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, role?.name || '未知角色'),
                  h('span', { style: { fontSize: '11px', color: kindColor(role?.kind), flex: '0 0 auto' } }, role?.kind === 'large' ? '大卡' : '小卡'),
                  h('span', { style: { ...styles.fieldHint, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, session?.title || '新对话'),
                  h('span', { style: { ...styles.badge, flex: '0 0 auto', background: state.enabled ? kindColor(role?.kind) : 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.14))', color: state.enabled ? (role?.kind === 'large' ? '#231a05' : '#fff') : 'inherit' } }, state.enabled ? '已开启' : '已关闭'),
                  h('button', { style: styles.button, flex: '0 0 auto', onClick: () => { setSessionId(sid); setManualSessionId(''); setRoleId(state.roleId || '') } }, '选中'),
                )
              }),
            )
          : h('div', { style: styles.empty }, '还没有会话绑定角色。'),
      )
    }

    function InjectPreview({ previewRole, previewError, previewText, previewBusy, onReload }) {
      const h = React.createElement
      return h('details', {
        style: styles.previewBox,
        onToggle: (event) => { if (event.currentTarget.open) onReload() },
      },
        h('summary', { style: styles.previewSummary }, '角色卡注入预览'),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('span', { style: styles.fieldHint }, previewRole ? `角色：${previewRole.name}` : '未选择角色'),
          h('button', { style: { ...styles.button, marginLeft: 'auto' }, onClick: onReload, disabled: previewBusy }, previewBusy ? '读取中…' : '刷新'),
        ),
        h('div', { style: styles.fieldHint }, 'cosplay:card · order 290 · 只读'),
        previewError
          ? h('div', { style: { ...styles.fieldHint, color: 'rgb(239,68,68)' } }, previewError)
          : h('pre', { style: styles.previewPre }, previewText || '展开后点「刷新」读取当前角色卡的注入内容。'),
      )
    }

    function RoleEditor({
      form, editingId, update, updateSmall, typeButton, textarea, smallFields,
      save, beginNew, busy, loadPreview, previewRole, previewError, previewText, previewBusy,
    }) {
      const h = React.createElement
      return h('div', { style: styles.card },
        h('div', { style: styles.row },
          h('div', { style: styles.sectionTitle }, editingId ? `编辑角色 · ${form.name || '未命名'}` : '新建角色'),
          h('div', { role: 'tablist', 'aria-label': '角色卡类型', style: { marginLeft: 'auto', ...styles.typeRow } },
            typeButton('small', '小卡'),
            typeButton('large', '大卡'),
          ),
        ),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          h('label', { style: styles.fieldLabel }, '角色名'),
          h('input', {
            style: { ...styles.input, width: '100%', minWidth: 0, boxSizing: 'border-box' },
            value: form.name,
            placeholder: '例如：洁尔佩塔',
            onChange: (event) => update({ name: event.target.value }),
          }),
        ),
        form.kind === 'small'
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
              h('div', { style: { ...styles.hint, paddingTop: '2px' } },
                '小卡是通用骨架：身份、意识、对用户的认知。没有单独特质/风格时，直接写进「意识」。'),
              smallFields.map((field) => h('div', { key: field.key, style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
                h('div', { style: styles.row },
                  h('label', { style: styles.fieldLabel }, field.label),
                  h('span', { style: { ...styles.fieldHint, marginLeft: 'auto' } }, `${(form.small[field.key] || '').length} 字`),
                ),
                textarea(form.small[field.key] || '', (text) => updateSmall(field.key, text), field.label, field.min),
                h('div', { style: styles.fieldHint }, field.hint),
              )),
            )
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
              h('div', { style: styles.row },
                h('label', { style: styles.fieldLabel }, '角色卡正文'),
                h('span', { style: { ...styles.fieldHint, marginLeft: 'auto' } }, `${(form.body || '').length} 字 · 不限字数`),
              ),
              textarea(form.body || '', (text) => update({ body: text }),
                '按你自己的顺序写：身份、人设、关系、经历、场景、私密场景……不限制结构。',
                '360px'),
              h('div', { style: styles.fieldHint }, '大卡不做模板，也不自动加标题；正文按你写的顺序接在【角色卡】后面。'),
            ),
        h('div', { style: styles.promptBox },
          h('div', { style: styles.row },
            h('label', { style: styles.fieldLabel }, '扮演提示词'),
            h('span', { style: { ...styles.fieldHint, marginLeft: 'auto' } }, `${(form.roleplayPrompt || '').length} 字`),
          ),
          textarea(form.roleplayPrompt || '', (text) => update({ roleplayPrompt: text }),
            '例如：角色扮演，你现在是 ta；根据对话续写；保持风格；不出戏；描写不要括号。',
            '120px'),
          h('div', { style: styles.fieldHint }, '每张卡独立；接在卡尾，不属于角色设定。当前场景由你的第一条消息承担。'),
        ),
        h('div', { style: styles.saveBar },
          h('button', { style: form.kind === 'large' ? styles.buttonAmber : styles.buttonPrimary, onClick: save, disabled: busy }, busy ? '保存中…' : '保存角色'),
          h('button', { style: styles.button, onClick: beginNew }, '清空 / 新建'),
          h('span', { style: styles.fieldHint }, `当前编辑：${form.kind === 'large' ? '大卡' : '小卡'} · ${formSize(form)} 字（不含提示词）`),
        ),
        h(InjectPreview, { previewRole, previewError, previewText, previewBusy, onReload: loadPreview }),
      )
    }

    function CosplaySectionV4({ store }) {
      const h = React.createElement
      const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
      const value = snapshot.value
      const { sessions, error: sessionError, loaded: sessionsLoaded, reload: reloadSessions } = useSessionOptions(store)
      const [form, setForm] = useState(makeEmptyForm)
      const [roleFilter, setRoleFilter] = useState('small')
      const [editingId, setEditingId] = useState('')
      const [notice, setNotice] = useState('')
      const [noticeError, setNoticeError] = useState(false)
      const notifyMessage = useCallback((text, isError = false) => {
        setNotice(text)
        setNoticeError(isError)
      }, [])
      const [pendingDelete, setPendingDelete] = useState('')
      const [sessionId, setSessionId] = useState('')
      const [manualSessionId, setManualSessionId] = useState('')
      const [roleId, setRoleId] = useState('')
      const [busy, setBusy] = useState(false)
      const [previewText, setPreviewText] = useState('')
      const [previewError, setPreviewError] = useState('')
      const [previewBusy, setPreviewBusy] = useState(false)

      const roles = value?.roles ?? []
      const enabled = value?.enabled === true
      const currentSessionId = sessionId || manualSessionId
      const currentState = currentSessionId ? (value?.sessions?.[currentSessionId] ?? null) : null
      const validRoleIds = new Set(roles.map((role) => role.id))

      useEffect(() => {
        if (sessionId || manualSessionId || !Array.isArray(sessions) || sessions.length === 0) return
        setSessionId(sessions[0].id)
      }, [sessions, sessionId, manualSessionId])

      useEffect(() => {
        if (!currentSessionId) { setRoleId(''); return }
        const saved = value?.sessions?.[currentSessionId]?.roleId || ''
        setRoleId(saved)
      }, [currentSessionId, value])
      const update = useCallback((patch) => setForm((f) => ({ ...f, ...patch })), [])
      const updateSmall = useCallback((key, text) => setForm((f) => ({
        ...f,
        small: { ...f.small, [key]: text },
      })), [])

      const beginNew = useCallback(() => {
        setEditingId('')
        setForm({ ...makeEmptyForm(), kind: roleFilter === 'large' ? 'large' : 'small' })
        notifyMessage('')
        setPendingDelete('')
      }, [roleFilter])

      const beginEdit = useCallback((role) => {
        setEditingId(role?.id || '')
        setForm(formFromRole(role))
        setRoleFilter(role?.kind === 'large' ? 'large' : 'small')
        notifyMessage('')
        setPendingDelete('')
      }, [])

      const save = useCallback(async () => {
        const name = form.name.trim()
        if (!name) { notifyMessage('角色名不能为空', true); return }
        setBusy(true)
        try {
          const card = {
            name,
            kind: form.kind === 'large' ? 'large' : 'small',
            small: { ...form.small },
            body: form.body,
            roleplayPrompt: form.roleplayPrompt,
          }
          const knownIds = new Set((value?.roles ?? []).map((role) => role.id))
          if (editingId) card.id = editingId
          const next = await store.mutate((remote) => remote.upsertRole(card))
          const roles = next?.roles || []
          // 编辑按 id；新建取「本次新增的那张」——同名旧卡不能被误认成刚保存的卡。
          const saved = card.id
            ? roles.find((role) => role.id === card.id)
            : roles.find((role) => !knownIds.has(role.id) && role.name === name)
          if (saved) {
            setEditingId(saved.id)
            setForm(formFromRole(saved))
          }
          notifyMessage('已保存')
        } catch (error) {
          notifyMessage(String(error && error.message ? error.message : error), true)
        } finally {
          setBusy(false)
        }
      }, [form, editingId, value, store])

      const removeRole = useCallback((role) => {
        if (pendingDelete !== role.id) {
          setPendingDelete(role.id)
          notifyMessage(`再次点击「删除」确认删除「${role.name}」`)
          return
        }
        setPendingDelete('')
        notifyMessage('')
        store.mutate((remote) => remote.removeRole(role.id)).catch((error) => {
          notifyMessage(String(error && error.message ? error.message : error), true)
        })
        if (editingId === role.id) beginNew()
      }, [pendingDelete, editingId, beginNew, store])

      const toggleGlobal = useCallback(() => {
        store.mutate((remote) => remote.setEnabled(!enabled)).catch((error) => {
          notifyMessage(String(error && error.message ? error.message : error), true)
        })
      }, [enabled, store])

      const bindCurrent = useCallback(async (nextRoleId, nextEnabled) => {
        if (!currentSessionId) { notifyMessage('请先选择一个会话', true); return }
        setBusy(true)
        try {
          await store.mutate((remote) => remote.bindSession(currentSessionId, nextRoleId || '', nextEnabled === true))
          notifyMessage(nextEnabled ? '已开启该会话' : '已关闭该会话')
        } catch (error) {
          notifyMessage(String(error && error.message ? error.message : error), true)
        } finally {
          setBusy(false)
        }
      }, [currentSessionId, store])
      const staleBindings = useMemo(() => {
        if (!sessionsLoaded || sessionError) return []
        const knownRoles = new Set((value?.roles ?? []).map((role) => role.id))
        const ids = new Set(Array.isArray(sessions) ? sessions.map((session) => session.id) : [])
        return Object.entries(value?.sessions ?? {})
          .filter(([sid, st]) => !ids.has(sid) || !st?.roleId || !knownRoles.has(st.roleId))
          .map(([sid]) => sid)
      }, [sessionsLoaded, sessionError, sessions, value?.sessions, value?.roles])

      const cleanStaleBindings = useCallback(async () => {
        if (staleBindings.length === 0) return
        setBusy(true)
        try {
          for (const sid of staleBindings) {
            await store.mutate((remote) => remote.clearSession(sid))
          }
          notifyMessage(`已清理 ${staleBindings.length} 条失效绑定`)
        } catch (error) {
          notifyMessage(String(error && error.message ? error.message : error), true)
        } finally {
          setBusy(false)
        }
      }, [staleBindings, store, notifyMessage])

      const previewRoleId = currentState?.roleId || editingId
      const previewRole = roles.find((role) => role.id === previewRoleId)
      const loadPreview = useCallback(async () => {
        if (!previewRoleId) {
          setPreviewText('')
          setPreviewError('先保存角色卡，或先给当前会话绑定角色。')
          return
        }
        setPreviewBusy(true)
        setPreviewError('')
        try {
          const res = await store.callRaw((remote) => remote.preview(previewRoleId, '', currentSessionId || undefined))
          if (!res || res.ok !== true) {
            setPreviewText('')
            setPreviewError(res?.error?.message || '预览失败')
            return
          }
          setPreviewText(res.value?.core || '')
        } catch (error) {
          setPreviewText('')
          setPreviewError(String(error && error.message ? error.message : error))
        } finally {
          setPreviewBusy(false)
        }
      }, [previewRoleId, currentSessionId, store])


      const roleLibrary = useMemo(() => {
        const BUILTIN_ROLE_IDS = new Set(['blue-fat-whale', 'jielpeita', 'lewantin'])
        const filteredRoles = roles.filter((role) => role.kind === roleFilter)
        const isBuiltinRole = (role) => role.builtin === true || BUILTIN_ROLE_IDS.has(role.id)
          || (role.name === '莱万汀' && role.kind === 'large' && (role.body || '').length < 3000)
        const builtinRoles = filteredRoles.filter((role) => isBuiltinRole(role))
        const userRoles = filteredRoles.filter((role) => !isBuiltinRole(role))
        const renderRoleItem = (role) => h('div', { key: role.id, style: styles.roleItem },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', width: '100%' } },
            h('div', {
              style: {
                ...styles.roleAccent,
                background: kindSoft(role.kind),
                color: role.kind === 'large' ? '#f59e0b' : 'var(--dsw-alias-label-inverse, #fff)',
              },
            }, role.emoji || (role.name || '?').trim().slice(0, 1)),
            h('div', { style: styles.roleInfo },
              h('div', { style: styles.roleName }, role.name),
              h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
                h('span', { style: { fontSize: '11px', fontWeight: 650, color: kindColor(role.kind) } }, role.kind === 'large' ? '大卡' : '小卡'),
                h('span', { style: styles.roleMeta }, `${formSize(formFromRole(role))} 字`),
              ),
            ),
          ),
          h('div', { style: styles.roleActions },
            h('button', { style: styles.button, onClick: () => beginEdit(role) }, '编辑'),
            h('button', { style: styles.buttonDanger, onClick: () => removeRole(role) },
              pendingDelete === role.id ? '确认删除' : '删除'),
          ),
        )
        const renderRoleGroup = (title, list) => list.length === 0 ? null : h('div', {
          style: { display: 'flex', flexDirection: 'column', gap: '6px' },
        },
          h('div', { style: styles.roleGroupTitle }, `${title} · ${list.length}`),
          list.map((role) => renderRoleItem(role)),
        )
        return h('div', { style: styles.card },
          h('div', { style: styles.row },
            h('div', { style: styles.sectionTitle }, '角色库'),
            h('span', { style: { ...styles.hint, flex: 1 } }, `${filteredRoles.length} / ${roles.length} 张`),
            h('div', { role: 'tablist', 'aria-label': '角色库类型筛选', style: styles.roleTabs },
              ['small', 'large'].map((kind) => h('button', {
                key: kind,
                type: 'button',
                role: 'tab',
                'aria-selected': roleFilter === kind,
                style: roleFilter === kind
                  ? { ...styles.typeActive, background: kindColor(kind), color: kind === 'large' ? '#231a05' : 'var(--dsw-alias-label-inverse, #fff)' }
                  : styles.typeIdle,
                onClick: () => setRoleFilter(kind),
              }, kind === 'large' ? '大卡' : '小卡')),
            ),
            h('button', { style: styles.buttonPrimary, onClick: beginNew }, '＋ 新建角色'),
          ),
          roles.length === 0
            ? h('div', { style: styles.empty }, '还没有角色。先建一张小卡，或者把现成的长卡贴进大卡。')
            : filteredRoles.length === 0
              ? h('div', { style: styles.empty }, `没有${roleFilter === 'large' ? '大卡' : '小卡'}。可以切换上方类型，或新建一张。`)
              : h('div', {
                  style: styles.roleList,
                  role: 'region',
                  'aria-label': '角色库列表',
                  tabIndex: 0,
                  onWheel: (event) => {
                    const el = event.currentTarget
                    if (el.scrollHeight <= el.clientHeight) return
                    const before = el.scrollTop
                    el.scrollTop = before + event.deltaY
                    if (el.scrollTop !== before) event.preventDefault()
                  },
                },
                  renderRoleGroup('默认角色', builtinRoles),
                  renderRoleGroup('我的角色', userRoles),
                ),
        )
      }, [roles, roleFilter, pendingDelete, beginNew, beginEdit, removeRole])

      const selectedSession = sessions.find((session) => session.id === currentSessionId)
      const currentRole = roles.find((role) => role.id === currentState?.roleId)
      const selectedRole = currentRole || roles.find((role) => role.id === roleId)
      const sessionBinding = useMemo(() => h(SessionBinding, {
        states: value?.sessions ?? {},
        sessions,
        roles,
        sessionId,
        setSessionId,
        manualSessionId,
        setManualSessionId,
        roleId,
        setRoleId,
        currentSessionId,
        currentState,
        selectedRole,
        selectedSession,
        currentRole,
        sessionError,
        reloadSessions,
        bindCurrent,
        busy,
      }), [value?.sessions, sessions, roles, sessionId, manualSessionId, roleId, currentSessionId, currentState, selectedRole, selectedSession, currentRole, sessionError, reloadSessions, bindCurrent, busy])

      if (snapshot.status === 'loading') return h('div', { style: styles.hint }, '会话剧本设置加载中…')
      if (snapshot.status === 'unavailable') {
        return h('div', { style: styles.hint }, `角色库不可用：${snapshot.error ?? '未知原因'}`)
      }

      const smallFields = [
        { key: 'identity', label: '身份简介', hint: '名字、种族、身份、外貌，以及会影响言行的来历。', min: '96px' },
        { key: 'consciousness', label: '意识', hint: '她怎么理解自己、想要什么、害怕什么；这是内心，不是履历。', min: '96px' },
        { key: 'traits', label: '核心特质（可选）', hint: '一条特质一行：名称 + 具体表现。没有就并进「意识」。', min: '90px' },
        { key: 'voice', label: '说话风格（可选）', hint: '自称、对用户的称呼、句长、口癖、害羞/紧张时的反应。', min: '72px' },
        { key: 'userView', label: '对管理员（用户）的认知', hint: '她在你眼里的身份、关系张力、她怎么称呼你。', min: '90px' },
      ]

      const textarea = (valueText, onChange, placeholder, minHeight) => h('textarea', {
        style: { ...styles.textarea, minHeight: minHeight || '80px' },
        value: valueText,
        placeholder,
        onChange: (event) => onChange(event.target.value),
      })

      const typeButton = (kind, label) => h('button', {
        style: form.kind === kind ? { ...styles.typeActive, background: kindColor(kind), color: kind === 'large' ? '#231a05' : '#fff' } : styles.typeIdle,
        onClick: () => { update({ kind }); setRoleFilter(kind) },
        type: 'button',
        role: 'tab',
        'aria-selected': form.kind === kind,
        tabIndex: form.kind === kind ? 0 : -1,
      }, label)

      return h('div', { style: styles.page },

        // ── 总开关 ───────────────────────────────────────────────────────────
        h('div', { style: styles.card },
          h('div', { style: styles.row },
            h('div', { style: styles.title }, '🎭 会话剧本'),
            h('label', {
              role: 'switch',
              'aria-checked': enabled,
              'aria-label': '会话剧本总开关',
              tabIndex: 0,
              style: { ...styles.switchTrack, marginLeft: 'auto' },
              onClick: toggleGlobal,
              onKeyDown: (event) => {
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault()
                  toggleGlobal()
                }
              },
            },
              h('span', {
                style: {
                  ...styles.switchBox,
                  background: enabled ? 'var(--dsw-specific-accent, #4d6bfe)' : styles.switchBox.background,
                },
              }, h('span', { style: { ...styles.switchKnob, left: enabled ? '19px' : '3px' } })),
              h('span', { style: styles.hint }, enabled ? '总开关：开启' : '总开关：关闭'),
            ),
          ),
          h('div', { style: styles.hint },
            enabled
              ? '只有下面已开启的会话会带着角色卡；其它会话保持默认助手身份。'
              : '总开关关闭时，所有会话都不扮演。'),
          h('div', { style: { ...styles.fieldHint, opacity: 0.58 } },
            '小提示：阅读宽度设为 25~40 字符，能显著提升角色对话的阅读体验。'),
          value?.health?.warning
            ? h('div', { style: { ...styles.hint, color: 'var(--dsw-alias-label-error, rgb(239,68,68))' } },
                `状态文件不可用，已进入只读：${value.health.warning}${value.health.path ? `（${value.health.path}）` : ''}`)
            : null,
          value?.readOnly && !value?.health?.warning
            ? h('div', { style: { ...styles.hint, color: 'var(--dsw-alias-label-error, rgb(239,68,68))' } },
                '状态文件来自更新版本，当前为只读；升级插件后才能写入。')
            : null,
          notice ? h('div', {
            style: { ...styles.hint, color: noticeError ? 'var(--dsw-alias-label-error, rgb(239,68,68))' : 'var(--dsw-alias-label-secondary, inherit)' },
          }, notice) : null,
        ),

        staleBindings.length > 0 ? h('div', { key: 'stale', style: styles.card },
          h('div', { style: styles.hint }, `有 ${staleBindings.length} 条失效绑定（会话或角色已删除）。它们不会再注入角色卡。`),
          h('div', { style: styles.row },
            h('button', { style: styles.button, disabled: busy, onClick: () => { void cleanStaleBindings() } }, '清理失效绑定'),
            h('span', { style: styles.fieldHint }, '清理会一并删除这些会话的本场提示。'),
          ),
        ) : null,

        roleLibrary,

        h(RoleEditor, {
          form, editingId, update, updateSmall, typeButton, textarea, smallFields,
          save, beginNew, busy, loadPreview, previewRole, previewError, previewText, previewBusy,
        }),

        sessionBinding,

        h('div', { style: styles.fieldHint }, '会话剧本 v2.1.1 · 小卡通用骨架 / 大卡自由正文 · 每张卡独立扮演提示词'),
      )
    }
  },
})
