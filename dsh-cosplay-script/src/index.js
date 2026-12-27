/**
 * dsh-cosplay-script — 主机侧核心插件（组合行 id: cosplay-core）。
 *
 * 当前版本（v2.0.0 / 卡 v7）。与上游 0.5.1 的关键差异：
 *
 *   1. **注入方式：卡走隐藏 runtime context**
 *      所有会话预设都通过 `cosplay:card` context 注入，用户界面不可见；
 *      不注册 section，不注册任何模型工具，不把条目正文推进聊天。
 *
 *   2. **作用域：全局 → 会话级**
 *      按会话查表渲染；另保留每会话「本场提示」（sessionNotes）数据。
 *
 *   3. **角色卡：小卡固定字段 / 大卡自由正文**
 *      小卡：身份简介 / 意识 / 核心特质 / 说话风格 / 对用户认知；
 *      大卡：用户自己的正文；两者都有独立 roleplayPrompt。
 *
 *   4. **持久化：$DSH_HOME/cosplay/<profile>.json**
 *      profile 重建/插件禁用不会连带丢卡；写入前留快照。
 *
 * 注：0.3.0 起 `AssembleContext` 带 `session`（以及 `agent`）；`scope` 仍是 Agent 对象。
 * 这里优先读 `assembly.session.id`，退回 `assembly.scope.id`，并对无会话的全局组装做兜底。
 *
 * ⚠ 零外部依赖约束（重要）：
 *   本插件以 `link:` 方式安装在 plugin-src 下。pnpm **不会**为 link 包安装
 *   dependencies，且 plugin-src 目录也解析不到 profile 的 node_modules
 *   （实测：从 plugin-src 里 require.resolve('@deepseek-ai/schemastery') → MODULE_NOT_FOUND）。
 *   因此这里**不能** import 任何内核包，否则宿主加载阶段抛 MODULE_NOT_FOUND，
 *   症状是「设置页里整个「角色扮演」页签消失」。
 *   两个内核包分别用本目录下的 *-lite.js 等价替换：
 *     @deepseek-ai/schemastery          → ./schemastery-lite.js
 *     @deepseek-ai/dsh-typert-protocol  → ./typert-lite.js
 *   （v2.0 起已不再注册任何模型工具，tools-lite 已删除。）
 *   佐证：OFM / conversation-manager 也是 link 安装且正常工作，它们的
 *   dependencies 全是空、只 import 内置模块与相对路径。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import z from './schemastery-lite.js'
import { markRemoteMethods, TypertRemoteService } from './typert-lite.js'
import {
  normalizeState,
  DEFAULT_ROLES,
  upsertRole,
  removeRole,
  findRole,
  nextId,
  setSessionRole,
  setSessionEnabled,
  clearSession,
  setSessionNote,
  setSessionNoteEvery,
  renderFullCard,
  KNOWN_STATE_KEYS,
  resolveSessionRole,
} from './store.js'

export const name = 'cosplay-core'
/**
 * 注入服务（cordis 字符串数组形式）。
 *
 * 说明：cordis 的 inject 是「声明后才能访问」—— 不在 inject 里的服务，
 * `ctx.get(name)` 也拿不到（返回 undefined）。所以 Remote 通道所需的
 * `typert` 必须显式声明。
 *
 * 已验证这些服务在宿主中都存在（否则 apply 永不执行、设置页消失）：
 *   systemPrompt / typert / settings —— 均由 dsh-base 提供。
 *   不声明 `tools`：本插件不注册任何模型工具，不需要这个硬依赖。
 */
export const inject = ['settings', 'systemPrompt', 'typert']

/** profile 条目 id：cordis.patch.yml 里 `- id: cosplay-core` 必须与此一致。 */
export const ENTRY_ID = 'cosplay-core'

/** 动态字段 schema（v3 兼容）。 */
const FieldSchema = z.object({
  key: z.string().required(),
  label: z.string().default(''),
  value: z.string().default(''),
})

/** v4 条目 schema：设定知识 / 剧情片段。 */
const EntrySchema = z.object({
  id: z.string().required(),
  title: z.string().default(''),
  keys: z.array(z.string()).default([]),
  exclude: z.array(z.string()).default([]),
  content: z.string().default(''),
  priority: z.number().default(50),
  always: z.boolean().default(false),
  sticky: z.number().default(0),
  cooldown: z.number().default(0),
})

/** v4 核心设定。 */
const CoreSchema = z.object({
  identity: z.string().default(''),
  personality: z.string().default(''),
  voice: z.string().default(''),
  rules: z.array(z.string()).default([]),
})

/** v4 扮演方式。 */
const PlaySchema = z.object({
  style: z.string().default(''),
  examples: z.string().default(''),
  note: z.string().default(''),
})

/** 槽位 schema：key 固定，标题可覆盖。 */
const SlotDefSchema = z.object({
  key: z.string().required(),
  title: z.string().default(''),
  maxChars: z.number().default(400),
  format: z.union(['text', 'list']).default('text'),
  hidden: z.boolean().default(false),
})

/** 角色卡 schema：v5 结构 + v3 的 fields（仅用于迁移与兼容）。 */
const RoleCardSchema = z.object({
  id: z.string().required(),
  name: z.string().required(),
  version: z.number().default(6),
  emoji: z.string().default(''),
  kind: z.union(['small', 'large']).default('small'),
  small: z.any().default({}),
  body: z.string().default(''),
  roleplayPrompt: z.string().default(''),
  system_prompt: z.string().default(''),
  slots: z.any().default({}),
  core: CoreSchema.default({}),
  play: PlaySchema.default({}),
  lore: z.array(EntrySchema).default([]),
  scenes: z.array(EntrySchema).default([]),
  fields: z.array(FieldSchema).default([]),
})

/** 会话状态 schema。 */
const SessionStateSchema = z.object({
  roleId: z.string().default(''),
  enabled: z.boolean().default(false),
})

/**
 * 本行 Config。字段全部 volatile：
 *   - 0.2.x 下只有 volatile 字段会出现在自动生成的设置表单里（本插件已关闭 auto）；
 *   - volatile-only 变更由 loader 原地提交进运行时引用，不重启插件。
 *
 * sessionStates 用「记录」形式（sessionId → 状态）。schemastery 没有 Record 类型，
 * 这里用 z.any() 承载并在 store 层做严格归一化（normalizeSessionStates）。
 */
export const Config = z.object({
  enabled: z.boolean().default(false).volatile(),
  roles: z.array(RoleCardSchema).default(DEFAULT_ROLES).volatile(),
  sessions: z.any().default({}).volatile(),
  sessionStates: z.any().default({}).volatile(),
  sessionNotes: z.any().default({}).volatile(),
})

/**
 * 读取 Config 字段：0.2.x 运行时把 Config 包成带 `.get()` 的引用（volatile 引用），
 * 普通对象下退化为普通值。引用可能逐层包裹，循环解包。
 */
function readField(holder) {
  let current = holder
  for (let depth = 0; depth < 8; depth++) {
    if (current === undefined || current === null) return current
    if (typeof current.get !== 'function') return current
    current = current.get()
  }
  return current
}

/**
 * 合并写入本行 Config。
 *
 * ⚠ 关于 `ctx.settings.update(ENTRY_ID, patch)`：
 *   桌面端会弹出 `No configurable plugin entry "cosplay-core"` —— 因为本行由
 *   profile 的 bundle patch 声明，没有注册成 settings 的「可配置条目」，
 *   settings.update 因此拒绝写入。
 *
 * 因此这里**先尝试 settings.update，失败则静默降级到 loader**：
 *   1. ctx.settings.update（桌面端会抛错 → 捕获后跳过）
 *   2. ctx.loader 的条目写入（若宿主暴露）
 * 任何一条成功即可；全都失败才抛错。
 *
 * B-17（2026-11-09）：手写 YAML / profile patch fallback 已删除。
 * 状态文件的权威通道是 `$DSH_HOME/cosplay/<profile>.json`；这里只在 JSON
 * 写失败时做内存同步，不再改 profile 的 cordis.patch.yml。
 */
async function writeConfig(ctx, patch) {
  const errors = []

  // 桩测试钩子（最优先，测试环境专用）
  if (typeof ctx.__test?.applyConfigPatch === 'function') {
    ctx.__test.applyConfigPatch(patch)
    return 'test-hook'
  }

  // ① 让宿主的内存引用同步（best-effort）。
  let wroteSettings = false
  if (typeof ctx.settings?.update === 'function') {
    try {
      await ctx.settings.update(ENTRY_ID, patch)
      wroteSettings = true
    } catch (error) {
      errors.push('settings: ' + String(error?.message ?? error))
    }
  }

  // ② loader 条目写入（宿主暴露时是内存同步的正确方式）
  try {
    const loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
    if (loader !== undefined && typeof loader.entries === 'function') {
      for (const entry of loader.entries()) {
        if (entry?.options?.id === ENTRY_ID) {
          if (typeof entry.update === 'function') {
            await entry.update({ config: { ...(entry.options?.config ?? {}), ...patch } })
            return 'loader.update'
          }
          if (typeof entry.patch === 'function') {
            await entry.patch({ config: patch })
            return 'loader.patch'
          }
        }
      }
      errors.push('loader: 未找到可写入口')
    }
  } catch (error) {
    errors.push('loader: ' + String(error?.message ?? error))
  }

  if (wroteSettings) return 'settings.update'
  throw new Error('dsh-cosplay-script: 无法持久化角色库（' + errors.join(' | ') + '）')
}

/**
 * DSH 主目录：优先环境变量，其次 `$HOME/.dsh`（不写死用户名）。
 * @returns 目录路径（无末尾斜杠）。
 */
function dshHome() {
  const env = process.env.DSH_HOME
  if (typeof env === 'string' && env) return env.replace(/[\\/]+$/, '')
  return `${homedir().replace(/\\/g, '/')}/.dsh`
}

// ── v4.1：独立状态文件 ───────────────────────────────────────────────────────
//
// 为什么不再把角色库写在 profile 的 cordis.patch.yml：
//   2026-11-04 desktop profile 被重建，patch 整块被重置，角色库随之消失。
//   状态放进 $DSH_HOME/cosplay/ 后，profile 重建/插件禁用都不会连带删除。
//
// 布局：
//   $DSH_HOME/cosplay/<profile>.json          # 当前状态（权威）
//   $DSH_HOME/cosplay/history/<ts>.json       # 每次写入前的快照（保留 20 份）
//   $DSH_HOME/cosplay/backup-patch-<ts>.yml   # 迁移时保留的旧 patch 副本

const STATE_SCHEMA_VERSION = 2

function cosplayHome() {
  return `${dshHome()}/cosplay`
}

/** profile 名只保留安全字符，避免路径穿越。 */
function safeProfileKey(value) {
  const key = String(value || '').trim().replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 64)
  return key || 'default'
}

/** 当前 profile 名（用于分文件）；定位不到时归到 default。 */
function cosplayProfileKey(ctx) {
  for (const getter of [
    () => ctx?.get?.('profileContext')?.name,
    () => ctx?.profileContext?.name,
    () => ctx?.reflect?.get?.('profileContext')?.name,
  ]) {
    try {
      const value = getter()
      if (typeof value === 'string' && value) return safeProfileKey(value)
    } catch { /* 继续 */ }
  }
  // baseUrl 兜底（形如 .../profiles/desktop）
  try {
    const parts = String(ctx?.baseUrl ?? '').replace(/\\/g, '/').split('/').filter(Boolean)
    const index = parts.lastIndexOf('profiles')
    if (index >= 0 && parts[index + 1]) return safeProfileKey(parts[index + 1])
  } catch { /* ignore */ }
  return 'default'
}

function cosplayStateFile(ctx) {
  return `${cosplayHome()}/${cosplayProfileKey(ctx)}.json`
}

function cosplayHistoryDir(ctx) {
  return `${cosplayHome()}/history/${cosplayProfileKey(ctx)}`
}

/** 状态 → JSON 文本。 */
export function serializeStateFile(state) {
  // 未知顶层字段先展开，已知字段在后；旧版本保存时不会把 1.2 的 pinned/memory 抹掉。
  const extra = Object.fromEntries(
    Object.entries(state ?? {}).filter(([key]) => !KNOWN_STATE_KEYS.has(key)),
  )
  return JSON.stringify({
    ...extra,
    schemaVersion: STATE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    enabled: state.enabled === true,
    roles: state.roles ?? [],
    sessions: state.sessions ?? state.sessionStates ?? {},
    sessionNotes: state.sessionNotes ?? {},
  }, null, 2) + '\n'
}

/** JSON 文本 → 归一化状态 + 版本元信息；解析失败返回 undefined。 */
export function parseStateFileWithMeta(text) {
  try {
    const raw = JSON.parse(String(text))
    if (!raw || typeof raw !== 'object') return undefined
    const version = Number(raw.schemaVersion)
    return {
      state: normalizeState(raw),
      schemaVersion: Number.isFinite(version) ? version : STATE_SCHEMA_VERSION,
      future: Number.isFinite(version) && version > STATE_SCHEMA_VERSION,
    }
  } catch {
    return undefined
  }
}

/** JSON 文本 → 归一化状态；解析失败返回 undefined。 */
export function parseStateFile(text) {
  return parseStateFileWithMeta(text)?.state
}

function readStateFile(ctx) {
  const file = cosplayStateFile(ctx)
  const corrupt = (reason) => {
    let archived = ''
    try {
      archived = `${file}.corrupt-${Date.now()}`
      renameSync(file, archived)
    } catch { /* ignore */ }
    return {
      state: undefined,
      schemaVersion: STATE_SCHEMA_VERSION,
      future: false,
      error: reason,
      corruptPath: archived || file,
    }
  }
  try {
    if (!existsSync(file)) return undefined
    const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    // 防御：异常大的状态文件不解析（避免卡启动）。
    if (text.length > 10 * 1024 * 1024) return corrupt('状态文件超过 10MB，已停止解析')
    const parsed = parseStateFileWithMeta(text)
    // 坏文件改名留档，下次启动会从 patch 重新播种。
    if (parsed === undefined) return corrupt('状态文件不是有效 JSON 或结构不正确')
    return parsed
  } catch (error) {
    return {
      state: undefined,
      schemaVersion: STATE_SCHEMA_VERSION,
      future: false,
      error: `读取状态文件失败：${String(error?.message ?? error)}`,
      corruptPath: file,
    }
  }
}

/** 写入前留一份快照，最多保留 20 份。 */
function snapshotStateFile(ctx) {
  const file = cosplayStateFile(ctx)
  if (!existsSync(file)) return
  try {
    mkdirSync(cosplayHistoryDir(ctx), { recursive: true })
    // 60 秒内只留一份快照：连续写不会把 20 份窗口刷爆。
    const existing = readdirSync(cosplayHistoryDir(ctx)).filter((name) => name.endsWith('.json')).sort()
    const latest = existing[existing.length - 1]
    if (latest) {
      try {
        if (Date.now() - statSync(`${cosplayHistoryDir(ctx)}/${latest}`).mtimeMs < 60_000) return
      } catch { /* 读不到 mtime 就继续拍快照 */ }
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    copyFileSync(file, `${cosplayHistoryDir(ctx)}/${stamp}.json`)
    const files = readdirSync(cosplayHistoryDir(ctx)).filter((name) => name.endsWith('.json')).sort()
    for (const name of files.slice(0, Math.max(0, files.length - 20))) {
      try { unlinkSync(`${cosplayHistoryDir(ctx)}/${name}`) } catch { /* ignore */ }
    }
  } catch { /* 快照失败不影响主写入 */ }
}

/** 原子写入状态文件（tmp + rename）。 */
function writeStateFile(ctx, state) {
  const file = cosplayStateFile(ctx)
  mkdirSync(cosplayHome(), { recursive: true })
  snapshotStateFile(ctx)
  const tmp = `${file}.tmp-${Date.now()}`
  writeFileSync(tmp, serializeStateFile(state), 'utf8')
  renameSync(tmp, file)
}



/**
 * 从投影缓存读会话标题（零 IO 快路径）。
 *
 * DSH 0.3.0 起读取面是 `sessionProjections.getProjectionsFromCache(header, ['title'])`；
 * 0.2.x 的 `sessionProjectionCache.cachedSnapshot(meta, ['title'])` / `cachedPredecessorTitle`
 * 在 0.3.0 已被删除，只作为旧宿主的兜底保留。两代返回的都是 `{ values: { title: string | null } }`。
 *
 * @param projections - `sessionProjections` 服务（0.3.x，可缺省）。
 * @param cache - `sessionProjectionCache` 服务（0.2.x，可缺省）。
 * @param meta - 会话头（lifecycle identity witness）。
 * @returns 标题；不可用时返回空串。
 */
function pickCachedTitle(block) {
  const value = block?.values?.title
  return typeof value === 'string' ? value.trim() : ''
}

function readCachedTitle(projections, cache, meta) {
  try {
    if (projections !== undefined && typeof projections.getProjectionsFromCache === 'function') {
      const hit = pickCachedTitle(projections.getProjectionsFromCache(meta, ['title']))
        || pickCachedTitle(projections.getProjectionsFromCache(meta, ['title'], { acceptLowerFormatVersion: true }))
      if (hit) return hit
    }
  } catch { /* 继续尝试旧宿主 */ }
  try {
    if (cache !== undefined && typeof cache.cachedSnapshot === 'function') {
      const hit = pickCachedTitle(cache.cachedSnapshot(meta, ['title']))
      if (hit) return hit
    }
  } catch { /* 继续尝试 */ }
  try {
    if (cache !== undefined && typeof cache.cachedPredecessorTitle === 'function') {
      const hit = pickCachedTitle(cache.cachedPredecessorTitle(meta))
      if (hit) return hit
    }
  } catch { /* ignore */ }
  return ''
}

// ── typert Remote（浏览器设置页的数据通道） ─────────────────────────────────
// 方法标记由 ./typert-lite.js 的 markRemoteMethods 完成（等价于宿主的 @Remote）。

/** 设置页可用的角色库读写服务（Remote 命名空间 `cosplay`）。 */
class CosplayRuntime extends TypertRemoteService {
  constructor(ctx, read, write, readOnly, health) {
    super(ctx, 'cosplay')
    this._read = read
    this._write = write
    this._readOnly = readOnly
    this._health = health
  }
  getState() {
    const state = this._read()
    const health = this._health?.()
    return {
      ...state,
      ...(this._readOnly?.() ? { readOnly: true } : {}),
      ...(health?.warning ? { health } : {}),
    }
  }
  /**
   * 列出会话，供设置页的会话选择器使用。
   *
   * 首选宿主自己的会话列表（`sessionController.list`）：它返回的 `SessionSummary`
   * 已带 `projections.values.title`、`updatedAt`、`cwd`，与侧栏看到的是同一份数据，零额外 IO。
   * DSH 0.4 起签名是 `list(signal)`；0.3 是 `list(request, signal)`，这里按声明参数个数兼容两代。
   * 宿主缺这个服务时退回 `sessionQuery.listSessions()` + 投影缓存 + 有界读日志兜底。
   */
  async _listNativeSessions(controller) {
    const signal = new AbortController().signal
    if (controller.list.length >= 2) return controller.list({}, signal)
    try {
      return await controller.list(signal)
    } catch (error) {
      // 兜住 0.3 上被包装 / 可选参数导致 length < 2 的两参实现。
      return controller.list({}, signal)
    }
  }
  async listSessions() {
    const controller = this._service('sessionController')
    if (controller !== undefined && typeof controller.list === 'function') {
      try {
        const value = await this._listNativeSessions(controller)
        if (Array.isArray(value?.items)) {
          const sessions = value.items.map((item) => ({
            id: typeof item?.sessionId === 'string' ? item.sessionId : '',
            cwd: typeof item?.cwd === 'string' ? item.cwd : '',
            time: typeof item?.updatedAt === 'number' ? item.updatedAt : 0,
            title: typeof item?.projections?.values?.title === 'string' ? item.projections.values.title : '',
          })).filter((item) => item.id !== '')
          return { ok: true, sessions, reason: '' }
        }
      } catch { /* 回退到 sessionQuery 路径 */ }
    }

    const query = this._service('sessionQuery')
    if (query === undefined || typeof query.listSessions !== 'function') {
      return { ok: false, sessions: [], reason: '宿主未提供 sessionQuery 服务' }
    }
    try {
      const records = await query.listSessions()
      const list = (Array.isArray(records) ? records : []).map((r) => {
        const header = r?.header ?? r ?? {}
        const id = header.id ?? r?.id ?? ''
        return {
          id: typeof id === 'string' ? id : '',
          cwd: typeof header.cwd === 'string' ? header.cwd : '',
          time: typeof header.createdAt === 'number' ? header.createdAt
            : typeof header.time === 'number' ? header.time : 0,
          __header: header,
        }
      }).filter((s) => s.id)

      // 标题来源：投影缓存（零 IO）；旧宿主用 sessionProjectionCache，新宿主用 sessionProjections。
      const projections = this._service('sessionProjections')
      const cache = this._service('sessionProjectionCache')
      const withTitles = list.map((s) => ({
        ...s,
        title: readCachedTitle(projections, cache, s.__header),
      }))

      // 仅对缓存缺失的最多 8 条读日志（有界并发 4）。
      const missing = withTitles
        .map((s, i) => ({ s, i }))
        .filter((x) => !x.s.title)
        .slice(0, 8)

      if (missing.length > 0 && typeof query.observeSession === 'function') {
        const CONCURRENCY = 4
        let cursor = 0
        const worker = async () => {
          while (cursor < missing.length) {
            const task = missing[cursor++]
            try {
              const t = await this._readTitleFromLog(query, task.s.id)
              if (t) withTitles[task.i] = { ...withTitles[task.i], title: t }
            } catch { /* 单条失败不影响整体 */ }
          }
        }
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, worker))
      }

      const sessions = withTitles.map(({ __header, ...rest }) => rest)
      return { ok: true, sessions, reason: '' }
    } catch (error) {
      return { ok: false, sessions: [], reason: String(error?.message ?? error) }
    }
  }

  /** 取宿主服务（兼容 ctx.get / ctx.reflect.get / 直接属性三层读法）。 */
  _service(name) {
    for (const getter of [
      () => this.ctx?.get?.(name),
      () => this.ctx?.reflect?.get?.(name),
      () => this.ctx?.[name],
    ]) {
      try {
        const value = getter()
        if (value !== undefined) return value
      } catch { /* 继续下一种 */ }
    }
    return undefined
  }

  /**
   * 读一个会话的显示标题（慢路径：读日志）。
   * @param query - sessionQuery 服务。
   * @param sessionId - 会话 id。
   * @returns 标题文本；读不到返回空串。
   */
  async _readTitleFromLog(query, sessionId) {
    let lease
    try {
      lease = await query.observeSession(sessionId, { projectionMode: 'none' })
      // 0.3.0：observation 以 Symbol.dispose 释放；events 已标 deprecated，优先走 data.readEvents()。
      const events = typeof lease?.data?.readEvents === 'function'
        ? await lease.data.readEvents()
        : (lease?.events ?? [])
      for (let i = events.length - 1; i >= 0; i--) {
        const e = events[i]
        if (e?.type !== 'session/title') continue
        const t = e?.data?.title
        if (typeof t === 'string' && t.trim()) return t.trim()
      }
      for (const e of events) {
        if (e?.type !== 'user/message') continue
        // 事件 data 就是 UserMessage 本身（content 直接在 data 上）；旧形状的 data.message 作为兜底。
        const content = e?.data?.content ?? e?.data?.message?.content
        const text = Array.isArray(content)
          ? content.filter((b) => b && b.type === 'text').map((b) => b.text).join(' ')
          : typeof content === 'string' ? content : ''
        const trimmed = String(text).replace(/\s+/g, ' ').trim()
        if (trimmed) return trimmed.slice(0, 40)
      }
      return ''
    } catch {
      return ''
    } finally {
      try {
        // 0.3.0 的 SessionObservation 只有 [Symbol.dispose]；0.2.x 的 release() 作为兜底。
        if (typeof lease?.[Symbol.dispose] === 'function') lease[Symbol.dispose]()
        else if (typeof lease?.release === 'function') await lease.release()
      } catch { /* ignore */ }
    }
  }
  // ── 写操作 ────────────────────────────────────────────────────────────────
  // 一律传「变更函数」而不是算好的状态：基线在写入队列内读取，避免并发丢失更新。
  async upsertRole(card) {
    return this._write((state) => upsertRole(state, card))
  }
  async removeRole(id) {
    return this._write((state) => removeRole(state, id))
  }
  async setEnabled(enabled) {
    return this._write((state) => ({ ...state, enabled: enabled === true }))
  }
  // ── 会话级 ──
  async setSessionRole(sessionId, roleId) {
    const id = roleId === '' || roleId === undefined || roleId === null ? null : roleId
    return this._write((state) => setSessionRole(state, sessionId, id))
  }
  async setSessionEnabled(sessionId, enabled) {
    return this._write((state) => setSessionEnabled(state, sessionId, enabled === true))
  }
  /**
   * 一次写入同时设置角色与开关。
   *
   * 为什么单独开一个方法：每次 `_write` 都会把整份配置序列化并落盘，
   * 分两次调用（先 setSessionRole 再 setSessionEnabled）等于写两遍文件 ——
   * 这是 UI 点一下要等的主要原因。合并后只写一次。
   *
   * @param sessionId - 会话 id。
   * @param roleId - 角色 id；空串或 null 表示不扮演。
   * @param enabled - 是否开启该会话的扮演。
   */
  async bindSession(sessionId, roleId, enabled) {
    const id = roleId === '' || roleId === undefined || roleId === null ? null : roleId
    return this._write((state) => setSessionEnabled(setSessionRole(state, sessionId, id), sessionId, enabled === true))
  }
  async clearSession(sessionId) {
    return this._write((state) => clearSession(state, sessionId))
  }
  /**
   * 设置页预览：返回已保存角色实际会注入的 core，以及给一条示例消息时的召回。
   */
  async preview(roleId, sampleText, sessionId) {
    const state = this._read()
    const role = findRole(state, roleId)
    if (!role) return { core: '', recall: '', coreChars: 0, recallChars: 0 }
    const core = renderFullCard(role)
    return { core, recall: '', coreChars: core.length, recallChars: 0 }
  }
  /** 设置某会话的「本场提示」（空串 = 清除）。 */
  async setSessionNote(sessionId, note) {
    return this._write((state) => setSessionNote(state, sessionId, note))
  }
  /** 设置本场提示的注入间隔（0/3/5/7 轮）。 */
  async setSessionNoteEvery(sessionId, every) {
    return this._write((state) => setSessionNoteEvery(state, sessionId, every))
  }
}
markRemoteMethods(CosplayRuntime.prototype, [
  'getState', 'listSessions', 'upsertRole', 'removeRole', 'setEnabled',
  'setSessionRole', 'setSessionEnabled', 'bindSession', 'clearSession', 'preview',
  'setSessionNote', 'setSessionNoteEvery',
])

const srcJsonCodec = (typeSymbol) => ({ mode: 'src-json', typeSymbol })

const strParam = (name) => ({ name, wire: name, source: 'json', codec: srcJsonCodec(`dsh-cosplay-script#${name}`) })

const COSPLAY_INVOCATIONS = [
  {
    id: 'dsh-cosplay-script#cosplay/getState',
    service: 'cosplay', namespace: 'cosplay', method: 'getState',
    invocation: { kind: 'direct' }, parameters: [],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/listSessions',
    service: 'cosplay', namespace: 'cosplay', method: 'listSessions',
    invocation: { kind: 'direct' }, parameters: [],
    result: srcJsonCodec('dsh-cosplay-script#SessionList'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/upsertRole',
    service: 'cosplay', namespace: 'cosplay', method: 'upsertRole',
    invocation: { kind: 'direct' }, parameters: [strParam('card')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/removeRole',
    service: 'cosplay', namespace: 'cosplay', method: 'removeRole',
    invocation: { kind: 'direct' }, parameters: [strParam('id')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/setEnabled',
    service: 'cosplay', namespace: 'cosplay', method: 'setEnabled',
    invocation: { kind: 'direct' }, parameters: [strParam('enabled')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/setSessionRole',
    service: 'cosplay', namespace: 'cosplay', method: 'setSessionRole',
    invocation: { kind: 'direct' }, parameters: [strParam('sessionId'), strParam('roleId')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/setSessionEnabled',
    service: 'cosplay', namespace: 'cosplay', method: 'setSessionEnabled',
    invocation: { kind: 'direct' }, parameters: [strParam('sessionId'), strParam('enabled')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/bindSession',
    service: 'cosplay', namespace: 'cosplay', method: 'bindSession',
    invocation: { kind: 'direct' }, parameters: [strParam('sessionId'), strParam('roleId'), strParam('enabled')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/clearSession',
    service: 'cosplay', namespace: 'cosplay', method: 'clearSession',
    invocation: { kind: 'direct' }, parameters: [strParam('sessionId')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/preview',
    service: 'cosplay', namespace: 'cosplay', method: 'preview',
    invocation: { kind: 'direct' }, parameters: [strParam('roleId'), strParam('sampleText'), strParam('sessionId')],
    result: srcJsonCodec('dsh-cosplay-script#Preview'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/setSessionNote',
    service: 'cosplay', namespace: 'cosplay', method: 'setSessionNote',
    invocation: { kind: 'direct' }, parameters: [strParam('sessionId'), strParam('note')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
  {
    id: 'dsh-cosplay-script#cosplay/setSessionNoteEvery',
    service: 'cosplay', namespace: 'cosplay', method: 'setSessionNoteEvery',
    invocation: { kind: 'direct' }, parameters: [strParam('sessionId'), strParam('every')],
    result: srcJsonCodec('dsh-cosplay-script#CosplayState'),
  },
]

const COSPLAY_MEMBERS = [
  { kind: 'method', name: 'getState', signature: 'getState(): CosplayState' },
  { kind: 'method', name: 'listSessions', signature: 'listSessions(): Promise<SessionList>' },
  { kind: 'method', name: 'upsertRole', signature: 'upsertRole(card: RoleCard): Promise<CosplayState>' },
  { kind: 'method', name: 'removeRole', signature: 'removeRole(id: string): Promise<CosplayState>' },
  { kind: 'method', name: 'setEnabled', signature: 'setEnabled(enabled: boolean): Promise<CosplayState>' },
  { kind: 'method', name: 'setSessionRole', signature: 'setSessionRole(sessionId: string, roleId: string | null): Promise<CosplayState>' },
  { kind: 'method', name: 'setSessionEnabled', signature: 'setSessionEnabled(sessionId: string, enabled: boolean): Promise<CosplayState>' },
  { kind: 'method', name: 'bindSession', signature: 'bindSession(sessionId: string, roleId: string | null, enabled: boolean): Promise<CosplayState>' },
  { kind: 'method', name: 'clearSession', signature: 'clearSession(sessionId: string): Promise<CosplayState>' },
  { kind: 'method', name: 'preview', signature: 'preview(roleId: string, sampleText: string, sessionId?: string): Promise<Preview>' },
  { kind: 'method', name: 'setSessionNote', signature: 'setSessionNote(sessionId: string, note: string): Promise<CosplayState>' },
  { kind: 'method', name: 'setSessionNoteEvery', signature: 'setSessionNoteEvery(sessionId: string, every: 0 | 3 | 5 | 7): Promise<CosplayState>' },
]

const TYPERT_MANIFEST = {
  package: 'dsh-cosplay-script',
  face: 'host',
  schemas: [],
  model: {
    services: [
      {
        key: 'cosplay',
        exportName: 'CosplayRuntime',
        description: 'Cosplay 角色库与开关（dsh-cosplay-script 设置页数据通道）。',
        tags: [],
        members: COSPLAY_MEMBERS,
      },
    ],
    events: [],
    objects: [],
  },
  invocations: COSPLAY_INVOCATIONS,
}

/** 角色卡注入：唯一隐藏 runtime context。 */
export const CARD_CONTEXT_NAME = 'cosplay:card'
const CARD_ORDER = 290

/**
 * 插件入口。
 * @param ctx - 插件上下文。
 * @param config - 本行 Config（0.2.x 为带 `.get()` 的 volatile 引用）。
 */
export function apply(ctx, config) {
  // ── 状态源 ────────────────────────────────────────────────────────────────
  // `config` 是 apply() 时拿到的 volatile 引用。**它不会因为我们写了文件而更新**：
  // 内核只在 settings.update 成功提交时原地改写它，而本插件走的是 bundle patch
  // （settings 不认这个条目）。因此这里维护一份进程内 override：
  //   - 写入成功后立刻缓存新状态 → UI 立即看到变化；
  //   - 重启后 override 为空，从文件读到已持久化的值。
  let memory = null

  // 读取的规范化结果做进程内缓存：config 在运行时不会变（我们只写补丁文件，
  // 不改这个引用），所以同一份对象可以复用。这既避免了每步重复深拷贝，
  // 也让上下文渲染缓存可以按对象身份命中断言（见下方 renderCache）。
  let configState = null
  const readFromConfig = () => {
    if (configState === null) {
      configState = normalizeState({
        enabled: readField(readStateRef().enabled),
        roles: readField(readStateRef().roles),
        sessionStates: readField(readStateRef().sessionStates),
        sessions: readField(readStateRef().sessions),
        sessionNotes: readField(readStateRef().sessionNotes),
      })
    }
    return configState
  }

  function readStateRef() {
    return readField(config) ?? {}
  }

  // ── v4.1：状态文件 ────────────────────────────────────────────────────────
  // 测试环境（ctx.__test）完全跳过文件读写，避免污染真实数据。
  const fileEnabled = typeof ctx.__test?.applyConfigPatch !== 'function'
  let fileState
  let fileLoaded = false
  let fileFuture = false
  let fileSchemaVersion = STATE_SCHEMA_VERSION
  let fileLoadWarning = ''
  let fileCorruptPath = ''
  let cardWarning = ''
  const cardSeen = new Set()
  const cardExpected = new Set()
  const readFileState = () => {
    if (!fileEnabled) return undefined
    if (!fileLoaded) {
      fileLoaded = true
      const loaded = readStateFile(ctx)
      fileState = loaded?.state
      fileFuture = loaded?.future === true
      fileSchemaVersion = loaded?.schemaVersion ?? STATE_SCHEMA_VERSION
      fileLoadWarning = loaded?.error || ''
      fileCorruptPath = loaded?.corruptPath || ''
    }
    return fileState
  }

  // 首次启动：把 patch 里的旧配置迁移到独立 JSON（只做一次）。
  if (fileEnabled && !existsSync(cosplayStateFile(ctx))) {
    try {
      let initial = readFromConfig()
      if (initial.roles.length === 0) {
        initial = normalizeState({ ...initial, roles: DEFAULT_ROLES })
      }
      if (initial.enabled || initial.roles.length > 0 || Object.keys(initial.sessions).length > 0) {
        writeStateFile(ctx, initial)
        fileState = initial
        fileLoaded = true
      }
    } catch (error) {
      console.warn('[dsh-cosplay-script] 状态迁移失败，继续使用 profile patch:', String(error?.message ?? error))
    }
  }

  const read = () => memory ?? readFileState() ?? readFromConfig()

  // ── 串行化写入 ────────────────────────────────────────────────────────────
  // 每次写入都要序列化整份配置并落盘（异步 I/O）。若不排队，连续两次操作会出现：
  //   调用方都基于旧 memory 计算新状态 → 后完成的那次覆盖前一次 → 丢失更新
  //   （典型复现：选完角色立刻点「开启该会话」，其中一次被吃掉）。
  // 因此写入按队列串行执行，且**在队列内**才读取基线状态。
  let writeChain = Promise.resolve()

  /**
   * 提交一次状态变更。
   * @param input - 新状态对象，或 `(current) => next` 的变更函数。
   *               传函数时基线在队列执行时刻读取，天然避免丢失更新。
   * @returns 写入后的状态。
   */
  const write = (input) => {
    const run = async () => {
      const base = read()
      if (fileFuture) {
        throw new Error(`状态文件来自更新版本（schemaVersion ${fileSchemaVersion}），当前插件为只读；请升级插件后再写`)
      }
      if (fileLoadWarning) {
        throw new Error(`状态文件不可用，已停止写入：${fileLoadWarning}${fileCorruptPath ? `（${fileCorruptPath}）` : ''}`)
      }
      const next = normalizeState(typeof input === 'function' ? input(base) : input)
      const extra = Object.fromEntries(
        Object.entries(next).filter(([key]) => !KNOWN_STATE_KEYS.has(key)),
      )
      const payload = {
        ...extra,
        enabled: next.enabled === true,
        roles: next.roles,
        sessions: next.sessions,
        sessionNotes: next.sessionNotes,
      }
      if (typeof ctx.__test?.applyConfigPatch === 'function') {
        ctx.__test.applyConfigPatch(payload)
      } else if (fileEnabled) {
        writeStateFile(ctx, next)
      } else {
        await writeConfig(ctx, payload)
      }
      memory = next
      return memory
    }
    const result = writeChain.then(run, run)
    // 队列本身不因单次失败而断裂
    writeChain = result.then(() => undefined, () => undefined)
    return result
  }

  // ── typert Remote（设置页数据通道；同时注册 `cosplay` 服务） ───────────────
  new CosplayRuntime(ctx, read, write, () => fileFuture, () => {
    if (fileLoadWarning) return { warning: fileLoadWarning, path: fileCorruptPath }
    if (cardWarning) return { warning: cardWarning }
    return null
  })
  // `typert` 在 inject 里（声明后才能 ctx.get 到），此处注册 manifest。
  // 注册失败不致命：工具与上下文注入仍然可用，只是设置页拿不到数据通道。
  try {
    ctx.effect(() => {
      const dispose = ctx.typert.register(TYPERT_MANIFEST)
      return () => {
        void dispose()
      }
    }, 'dsh-cosplay-script: typert manifest')
  } catch (error) {
    console.warn('[dsh-cosplay-script] typert manifest 注册失败:', String(error?.message ?? error))
  }

  // ── 关闭自动生成的设置表单（本插件自带设置页） ─────────────────────────────
  // settings 已在 inject 里声明，直接用即可（不再嵌套一层 ctx.inject）。
  ctx.effect(() => ctx.settings.configure({ auto: false }, ctx.fiber), 'dsh-cosplay-script: settings presentation')

  // ── 注入层：唯一一条 cosplay:card runtime context ───────────────────────────
  const cardCache = new WeakMap()
  const cardText = (assembly) => {
    // 0.3.0 的 AssembleContext 带 session；scope 仍是 Agent（其 id 同样等于会话 id）。
    const sessionId = assembly?.session?.id ?? assembly?.scope?.id
    if (typeof sessionId !== 'string' || !sessionId) return ''
    try {
      const role = resolveSessionRole(read(), sessionId)
      if (!role) return ''
      const hit = cardCache.get(role)
      // 命中缓存也要记「本轮见过卡」，否则 inbox 诊断会误报卡片没进请求。
      cardSeen.add(sessionId)
      if (hit !== undefined) return hit
      const text = renderFullCard(role)
      cardCache.set(role, text)
      return text
    } catch (error) {
      console.warn('[dsh-cosplay-script] card render failed:', String(error?.message ?? error))
      return ''
    }
  }
  ctx.systemPrompt.context({
    name: CARD_CONTEXT_NAME,
    order: CARD_ORDER,
    interpolate: false,
    text: cardText,
  })
  if (typeof ctx.on === 'function') {
    ctx.effect(() => {
      const dispose = ctx.on('agent/inbox/claimed', ({ agent }) => {
        const sid = agent?.session?.id ?? agent?.id
        if (!sid) return
        try {
          const role = resolveSessionRole(read(), sid)
          const expected = Boolean(role)
          if (cardSeen.has(sid)) cardWarning = ''
          else if (cardExpected.has(sid)) cardWarning = '角色卡 context 未进入本次请求；请检查预设的 includeRuntimeContext 是否为 true'
          cardSeen.delete(sid)
          if (expected) cardExpected.add(sid)
          else { cardExpected.delete(sid); cardWarning = '' }
        } catch { /* diagnostic only */ }
      })
      return () => { try { dispose?.() } catch { /* ignore */ } }
    }, 'dsh-cosplay: card injection check')
  }

  console.log(`[dsh-cosplay-script] cosplay-core activated (entry=${ENTRY_ID}, mode=context, scope=session)`)
}
