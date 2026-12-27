/**
 * 客户端渲染冒烟测试（无需浏览器）。
 *
 * 目的：捕获「factory return 之后的 const 未初始化」这类只在运行期才炸的问题。
 * 做法：用最小 React 桩 + fake ctx 调用 apply()，拿到 settings.section 的渲染函数，
 * 直接执行组件函数，确认它返回一棵 div 树而不是抛异常。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const CLIENT = join(HERE, '..', 'src', 'client.js')

test('client: 设置页 section 能渲染（无 TDZ / 空返回）', async () => {
  let captured
  globalThis.window = { __ModuleLoader__: { load: (def) => { captured = def } } }

  const hooks = { list: [], index: 0 }
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (init) => {
      const index = hooks.index++
      if (!(index in hooks.list)) hooks.list[index] = typeof init === 'function' ? init() : init
      return [hooks.list[index], (value) => {
        hooks.list[index] = typeof value === 'function' ? value(hooks.list[index]) : value
      }]
    },
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    memo: (component) => component,
    useEffect: () => {},
    useRef: (value) => ({ current: value }),
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }

  const state = {
    enabled: true,
    roles: [{
      id: 'r1',
      name: 'R',
      kind: 'small',
      small: { identity: '身份正文', consciousness: '意识正文', traits: '特质正文', voice: '语气正文', userView: '用户正文' },
      body: '',
      roleplayPrompt: '扮演要求',
    }],
    sessions: {},
  }

  let sectionRender = null
  let resolveState
  const statePromise = new Promise((resolve) => { resolveState = resolve })
  const remote = {
    getState: () => statePromise,
    listSessions: async () => ({ ok: true, value: { ok: true, sessions: [] } }),
    upsertRole: async () => ({ ok: true, value: state }),
    setEnabled: async () => ({ ok: true, value: state }),
    bindSession: async () => ({ ok: true, value: state }),
    clearSession: async () => ({ ok: true, value: state }),
    removeRole: async () => ({ ok: true, value: state }),
  }
  const slots = {
    inject: (_name, cb) => { cb(); return () => {} },
    register: (meta, render) => {
      if (meta && meta.name === 'settings.section') sectionRender = render
      return () => {}
    },
  }
  const child = { slots }
  const injected = []
  let mounted = 0
  const ctx = {
    // 0.4 的 remote:cosplay 用 ctx.get 直接取，不通过属性代理，也不需要 inject 关联键。
    remote: { $mount: async () => { mounted += 1; return () => {} } },
    inject: (deps, cb) => {
      injected.push([...deps])
      if (deps.includes('slots')) cb(child)
      else cb({ effect: (fn) => fn(), settings: { configure: () => () => {} } })
      return Object.assign(Promise.resolve(), { dispose: async () => {} })
    },
    effect: (fn) => { fn(); return () => {} },
    typert: { register: () => () => {} },
    settings: { update: async () => {} },
    get: (name) => name === 'remote:cosplay' ? remote : undefined,
    on: () => () => {},
    fiber: {},
  }

  await import(pathToFileURL(CLIENT).href)
  assert.ok(captured, 'client.js 应调用 __ModuleLoader__.load')
  const mod = captured.factory((name) => {
    if (name === 'react') return React
    throw new Error(`unexpected require: ${name}`)
  })
  await mod.apply(ctx)
  await new Promise((resolve) => setTimeout(resolve, 30))

  assert.equal(mounted, 1, '应先挂载 cosplay Remote')
  assert.deepEqual(injected, [['slots']], '只注入 slots，不再依赖已弃用的 remote.cosplay 关联键')
  assert.equal(typeof sectionRender, 'function', '应注册 settings.section')
  const element = sectionRender()
  // 第一帧：getState 未 resolve，走 loading 分支。
  hooks.index = 0
  const loadingTree = element.type(element.props)
  const loadingHooks = hooks.index
  assert.ok(loadingTree && loadingTree.type === 'div', 'loading 也应返回 div')
  assert.ok(JSON.stringify(loadingTree).includes('加载中'), '第一帧应是加载中')

  // 第二帧：resolve 后走 ready 分支；Hook 数必须与 loading 帧一致。
  resolveState({ ok: true, value: state })
  await new Promise((resolve) => setTimeout(resolve, 30))
  hooks.index = 0
  const tree = element.type(element.props)
  const readyHooks = hooks.index
  assert.ok(tree && tree.type === 'div', 'section 应返回 div，而不是 null / 抛错')
  assert.equal(loadingHooks, readyHooks, 'loading 与 ready 的 Hook 数量必须一致')
  const renderDeep = (node) => {
    if (node === null || node === undefined) return null
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(renderDeep)
    if (typeof node.type === 'function') return renderDeep(node.type(node.props))
    return {
      type: typeof node.type === 'string' ? node.type : 'component',
      props: node.props,
      children: (node.children || []).map(renderDeep),
    }
  }
  const text = JSON.stringify(renderDeep(tree))
  assert.ok(text.includes('身份简介'), '应渲染小卡身份字段')
  assert.ok(text.includes('对管理员（用户）的认知'), '应渲染用户认知字段')
  assert.ok(text.includes('扮演提示词'), '应渲染每张卡独立的扮演提示词')
  assert.ok(text.includes('角色卡注入预览'), '应渲染角色卡注入预览入口')
  assert.ok(text.includes('角色库类型筛选'), '角色库应有小卡/大卡切换')
  assert.ok(text.includes('我的角色'), '用户角色应单独分组')
  assert.ok(text.includes('cosplay:card'), '预览应标明角色卡 context')
  assert.ok(text.includes('小卡'), '应显示卡类型')
  assert.ok(text.includes('25~40 字符'), '总开关下应有阅读宽度提示')
  assert.equal(text.includes('本场提示（小卡）'), false, '本场提示 UI 已下线')
  assert.ok(text.includes('会话剧本 v2.1.1'), '页脚版本应与插件版本一致')
})
