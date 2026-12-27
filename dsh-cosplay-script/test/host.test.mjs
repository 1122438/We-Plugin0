/**
 * 主机侧集成测试（零外部依赖，无需真实 DSH）。
 *
 * 用最小 stub ctx 加载 `src/index.js` 的 `apply()`，验证：
 *   - 只注册 1 个隐藏 runtime context（cosplay:card）
 *   - 会话级隔离（不同 sessionId 取到不同角色）
 *   - 总开关 / 会话开关的联动
 *   - 服务通过 reflect.provide 注册（Gateway 能发现的前提）
 *   - 12 个 Remote 端点已标记
 *   - **并发写入不丢失更新**（串行写队列）
 *   - 会话 id 校验
 *
 * 运行：node test/host.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC_DIR = join(HERE, '..', 'src')

// ── 构造 stub ctx ────────────────────────────────────────────────────────────
const registered = { sections: [], contexts: [], tools: [], services: [], variables: new Map() }
const eventHandlers = new Map()
const reflectProps = {}
const services = new Map()

const reflect = {
  props: reflectProps,
  provide(name, value) {
    reflectProps[name] = { type: 'service' }
    services.set(name, value)
    return async () => { delete reflectProps[name]; services.delete(name) }
  },
}

/** 写盘记录（用于验证并发与序列化）。 */
const writes = []

const baseCtx = {
  effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
  inject: (_deps, cb) => cb({
    effect: (fn) => { const d = fn(); return typeof d === 'function' ? d : () => {} },
    settings: { configure: () => () => {} },
  }),
  systemPrompt: {
    context: (entry) => { registered.contexts.push(entry); return () => {} },
    section: (entry) => { registered.sections.push(entry); return () => {} },
    variable: (name, provider) => { registered.variables.set(name, provider); return () => {} },
  },
  on: (name, handler) => {
    eventHandlers.set(name, handler)
    return () => { if (eventHandlers.get(name) === handler) eventHandlers.delete(name) }
  },
  tools: { register: (t) => { registered.tools.push(t); return () => {} } },
  typert: { register: () => () => {} },
  settings: { configure: () => () => {}, update: async () => { throw new Error('No configurable plugin entry') } },
  reflect,
  get: (k) => services.get(k),
  fiber: {},
  // 仅测试用：把写盘替换成可观测的内存操作
  __test: {
    applyConfigPatch(patch) {
      writes.push(JSON.parse(JSON.stringify(patch)))
    },
  },
}

const config = {
  enabled: true,
  roles: [
    {
      id: 'role-a',
      name: '角色A',
      kind: 'small',
      small: { identity: 'A 的身份', consciousness: 'A 的意识', traits: 'A 的特质', voice: 'A 的语气', userView: 'A 的用户' },
      body: '',
      roleplayPrompt: 'A 的扮演提示词',
    },
    {
      id: 'role-b',
      name: '角色B',
      kind: 'large',
      body: '# 角色：角色B\n\n## 身份\nB 的正文',
      roleplayPrompt: 'B 的扮演提示词',
    },
  ],
  sessionStates: {
    'session-A': { roleId: 'role-a', enabled: true },
    'session-B': { roleId: 'role-b', enabled: true },
  },
}

const mod = await import(`file:///${SRC_DIR.replace(/\\/g, '/')}/index.js`)
assert.equal(mod.inject.includes('tools'), false, '插件不应依赖 tools 服务（不再注册任何模型工具）')
mod.apply(baseCtx, config)

// ── 1. 注册形态 ──────────────────────────────────────────────────────────────
assert.equal(registered.sections.length, 0, '不再注册 system prompt section')
assert.equal(registered.contexts.length, 1, '只注册隐藏卡 context')
const cardCtx = registered.contexts.find((c) => c.name === 'cosplay:card')
assert.ok(cardCtx, '应注册 cosplay:card')
assert.equal(cardCtx.order, 290)
assert.equal(cardCtx.interpolate, false)
assert.equal(registered.tools.length, 0, '插件不再暴露任何模型工具')

// ── 2. 会话级隔离：两种卡都走同一个 context ─────────────────────────────────
const cardA = cardCtx.text({ scope: { id: 'session-A' } })
assert.match(cardA, /【角色卡】/)
assert.match(cardA, /## 身份简介\nA 的身份/)
assert.match(cardA, /## 意识\nA 的意识/)
assert.match(cardA, /## 核心特质\nA 的特质/)
assert.match(cardA, /## 说话风格\nA 的语气/)
assert.match(cardA, /## 对管理员（用户）的认知\nA 的用户/)
assert.match(cardA, /A 的扮演提示词$/)
const cardB = cardCtx.text({ scope: { id: 'session-B' } })
assert.match(cardB, /^【角色卡】\n\n# 角色：角色B/)
assert.match(cardB, /B 的正文/)
assert.match(cardB, /B 的扮演提示词$/)
assert.equal(cardCtx.text({ scope: { id: 'session-unknown' } }), '', '未绑定会话应返回空串')
assert.equal(cardCtx.text({}), '', '无 scope 应安全返回空串')
assert.equal(cardCtx.text(undefined), '', 'undefined scope 应安全返回空串')

// ── 4. 服务与 Remote ────────────────────────────────────────────────────────
assert.ok(reflectProps.cosplay, '应通过 reflect.provide 注册 cosplay')
const svc = services.get('cosplay')
assert.ok(svc)
const MARKERS = '@deepseek-ai/dsh-typert-protocol/remote-methods'
const marked = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(svc), MARKERS)?.value?.methods ?? []
const methods = marked.map((m) => m.method).sort()
assert.deepEqual(methods, [
  'bindSession', 'clearSession', 'getState', 'listSessions', 'preview', 'removeRole',
  'setEnabled', 'setSessionEnabled', 'setSessionNote', 'setSessionNoteEvery', 'setSessionRole', 'upsertRole',
])

// ── 5. 并发写入不丢更新 ─────────────────────────────────────────────────────
const sids = ['c1', 'c2', 'c3', 'c4', 'c5']
await Promise.all(sids.map((sid) => svc.bindSession(sid, 'role-a', true)))
const after = svc.getState()
for (const sid of sids) {
  assert.ok(after.sessions[sid], `并发绑定 ${sid} 不应丢失`)
  assert.equal(after.sessions[sid].enabled, true)
}

// ── 6. 会话 id 校验 ────────────────────────────────────────────────────────
await assert.rejects(() => svc.bindSession('', 'role-a', true), /会话 id 无效/)
await assert.rejects(() => svc.clearSession(''), /会话 id 无效/)

// ── 7. 总开关 / 会话开关 ───────────────────────────────────────────────────
await svc.setEnabled(false)
assert.equal(cardCtx.text({ scope: { id: 'session-A' } }), '', '总开关关闭应停止注入')
await svc.setEnabled(true)
await svc.bindSession('session-A', 'role-a', false)
assert.equal(cardCtx.text({ scope: { id: 'session-A' } }), '', '会话关闭应返回空串')
assert.match(cardCtx.text({ scope: { id: 'session-B' } }), /角色B/, '其它会话不受影响')

// ── 8. 新卡 upsert / 删除 / 预览 ───────────────────────────────────────────
const created = await svc.upsertRole({
  name: '新角色',
  kind: 'small',
  small: { identity: '旧接口迁移', consciousness: 'C', traits: 'T', voice: 'V', userView: 'U' },
  roleplayPrompt: 'P',
})
const newRole = created.roles.find((r) => r.name === '新角色')
assert.ok(newRole)
assert.equal(newRole.kind, 'small')
assert.equal(newRole.small.identity, '旧接口迁移')
const preview = await svc.preview(newRole.id, '')
assert.match(preview.core, /旧接口迁移/)
assert.match(preview.core, /P$/)
const removed = await svc.removeRole(newRole.id)
assert.equal(removed.roles.some((r) => r.id === newRole.id), false)

// ── 9. 客户端/主机 Remote 方法对齐 ─────────────────────────────────────────
const clientSrc = readFileSync(join(SRC_DIR, 'client.js'), 'utf8')
const hostSrc = readFileSync(join(SRC_DIR, 'index.js'), 'utf8')
const idRe = /id: '([^']+#cosplay\/[A-Za-z]+)'/g
const hostIds = [...new Set([...hostSrc.matchAll(idRe)].map((m) => m[1]))].sort()
const clientIds = [...new Set([...clientSrc.matchAll(idRe)].map((m) => m[1]))].sort()
assert.deepEqual(clientIds, hostIds, '客户端与主机的 Remote invocation id 必须完全一致')

// ── 10. 客户端 module id ───────────────────────────────────────────────────
const pkg = JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8'))
assert.ok(clientSrc.includes(`id: '${pkg.name}'`), 'client.js 的 module id 必须等于包名')

// ── 11. 状态文件编解码（v6）────────────────────────────────────────────────
const sampleState = {
  enabled: true,
  roles: [{
    id: 'r1',
    name: 'R',
    kind: 'small',
    small: { identity: 'I', consciousness: 'C', traits: 'T', voice: 'V', userView: 'U' },
    body: '',
    roleplayPrompt: 'P',
    version: 6,
  }],
  sessionStates: { 'session-a': { roleId: 'r1', enabled: true } },
  sessionNotes: { 'session-a': '雨夜，门没锁' },
}
const parsedState = mod.parseStateFile(mod.serializeStateFile(sampleState))
assert.equal(parsedState.enabled, true)
assert.equal(parsedState.roles[0].kind, 'small')
assert.equal(parsedState.roles[0].small.identity, 'I')
assert.equal(parsedState.roles[0].roleplayPrompt, 'P')
assert.equal(parsedState.sessions['session-a'].enabled, true)
assert.equal(parsedState.sessionNotes['session-a'], '雨夜，门没锁')
assert.equal('thinkingStyle' in parsedState, false)
assert.equal('slotSchema' in parsedState, false)

// 未知顶层字段透传
const futureRaw = JSON.stringify({
  schemaVersion: 1,
  enabled: true,
  pinned: { text: '不要替用户做决定' },
  roles: [],
  sessionStates: {},
  sessionNotes: {},
})
const futureMeta = mod.parseStateFileWithMeta(futureRaw)
assert.deepEqual(futureMeta.state.pinned, { text: '不要替用户做决定' })
const roundTrip = JSON.parse(mod.serializeStateFile(futureMeta.state))
assert.deepEqual(roundTrip.pinned, { text: '不要替用户做决定' })

// ── 2.5 本场提示已下线：卡 context 不包含提示 ─────────────────────────────
assert.doesNotMatch(cardCtx.text({ scope: { id: 'session-A' } }), /## 本场提示/, '本场提示不应拼进角色卡 context')
assert.equal(registered.contexts.some((c) => c.name === 'cosplay:note'), false, '本场提示 context 不应注册')

// ── 12. 0.3.0：AssembleContext 带 session；缓存命中也要记 cardSeen ──────────
assert.match(cardCtx.text({ session: { id: 'session-B' } }), /角色B/, '应优先读 AssembleContext.session.id')
await svc.setEnabled(true)
await svc.bindSession('session-B', 'role-b', true)
const fireInbox = (sid) => eventHandlers.get('agent/inbox/claimed')?.({ agent: { session: { id: sid } }, message: {}, turn: 1 })
cardCtx.text({ session: { id: 'session-B' } })
fireInbox('session-B')
cardCtx.text({ session: { id: 'session-B' } })   // 同一 role 对象：走缓存命中
fireInbox('session-B')
assert.equal(svc.getState().health, undefined, '缓存命中不应误报「角色卡没进请求」')

// ── 13. listSessions 首选原生 sessionController.list（兼容 0.4 与 0.3 两代签名） ──
const nativeItems = [
  { sessionId: 's-native', updatedAt: 123, cwd: '/p', projections: { values: { title: '原生标题' } } },
  { sessionId: 's-blank', updatedAt: 124, cwd: '/p' },
  { updatedAt: 125 },
]
const native400 = []
services.set('sessionController', {
  // DSH 0.4.0-rc.1：list(signal) 只接收一个 AbortSignal。
  list: async (signal) => {
    native400.push(signal)
    signal?.throwIfAborted()
    return { items: nativeItems }
  },
})
const nativeList = await svc.listSessions()
assert.equal(native400.length, 1, '0.4 的单参 list 应只调用一次')
assert.ok(native400[0] instanceof AbortSignal, '0.4 应把 AbortSignal 作为第一个参数传入')
assert.equal(nativeList.ok, true)
assert.equal(nativeList.sessions.length, 2, '没有 id 的条目应被丢弃')
assert.equal(nativeList.sessions.find((x) => x.id === 's-native').title, '原生标题')
assert.equal(nativeList.sessions.find((x) => x.id === 's-blank').title, '')
services.delete('sessionController')

const native300 = []
services.set('sessionController', {
  // DSH 0.3：list(request, signal) 两参。
  list: async (request, signal) => {
    native300.push([request, signal])
    signal?.throwIfAborted()
    return { items: nativeItems }
  },
})
const legacyList = await svc.listSessions()
assert.equal(native300.length, 1, '0.3 的两参 list 应只调用一次')
assert.deepEqual(native300[0][0], {}, '0.3 的第一个参数应为空请求对象')
assert.ok(native300[0][1] instanceof AbortSignal, '0.3 的第二个参数应为 AbortSignal')
assert.equal(legacyList.ok, true)
assert.equal(legacyList.sessions.length, 2)
services.delete('sessionController')

// ── 14. 兜底：sessionQuery + sessionProjections 投影缓存 ──────────────────
const cacheCalls = []
services.set('sessionQuery', {
  listSessions: async () => [{ header: { id: 's-proj', cwd: '/x', createdAt: 5 } }],
  observeSession: async () => { throw new Error('有缓存时不应读日志') },
})
services.set('sessionProjections', {
  getProjectionsFromCache: (header, keys) => {
    cacheCalls.push([header.id, keys])
    return { values: { title: '缓存标题' } }
  },
})
const cachedList = await svc.listSessions()
assert.equal(cachedList.sessions[0].title, '缓存标题')
assert.deepEqual(cacheCalls[0][1], ['title'], '按 title 键读投影缓存')
assert.equal(cacheCalls[0][0], 's-proj')
services.delete('sessionProjections')

// ── 15. 兜底：observeSession 的 lease 必须用 Symbol.dispose 释放 ───────────
let disposed = 0
let readEventsCalls = 0
services.set('sessionQuery', {
  listSessions: async () => [{ header: { id: 's-log', cwd: '/x', createdAt: 5 } }],
  observeSession: async () => ({
    data: {
      readEvents: async () => {
        readEventsCalls += 1
        return [{ type: 'user/message', data: { content: [{ type: 'text', text: '第一条用户消息 ' }] } }]
      },
    },
    events: [],
    [Symbol.dispose]: () => { disposed += 1 },
  }),
})
const logList = await svc.listSessions()
assert.equal(logList.sessions[0].title, '第一条用户消息')
assert.equal(readEventsCalls, 1, '应优先用 data.readEvents()')
assert.equal(disposed, 1, 'observation 必须释放（[Symbol.dispose]）')
services.delete('sessionQuery')

console.log('✓ 主机侧集成测试全部通过')
console.log(`  section: ${registered.sections.length} 个 | context: ${registered.contexts.length} 个 | tools: ${registered.tools.length} 个 | Remote 端点: ${methods.length} 个`)
console.log(`  并发写入: ${sids.length}/5 全部保留 | 写盘次数: ${writes.length}`)
