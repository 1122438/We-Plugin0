/**
 * dsh-cosplay-script — 纯函数角色库逻辑（零依赖，可独立测试）。
 *
 * 当前模型（v2.0.0 / 卡 v7）：
 *   1. **小卡固定字段**：identity / consciousness / traits / voice / userView；
 *   2. **大卡自由正文**：body；
 *   3. **每张卡独立 roleplayPrompt**，渲染时接在卡尾；
 *   4. **旧 v3–v5 数据只作迁移来源**：slots / fields / lore / scenes / play 读取后
 *      合成为 small/body，不再写回。
 *
 * 状态结构（存在 cosplay-core 行的 volatile Config 里）：
 *   enabled: boolean
 *   roles: [ RoleCard ]
 *   sessions: { [sessionId]: { roleId: string|null, enabled: boolean } }
 *   sessionNotes: { [sessionId]: string }
 */

/** 每会话本场提示的硬上限（UI、工具、存储共用）。 */
export const SESSION_NOTE_MAX = 200

/** 随插件内置的唯一默认角色（字段已迁移到 fields[] 形式）。 */
/** 内置三张默认角色：小卡两张 + 大卡一张。 */
export const DEFAULT_ROLES = [
  {
    "id": "blue-fat-whale",
    "builtin": true,
    "name": "蓝色大肥鱼",
    "emoji": "",
    "kind": "small",
    "small": {
      "identity": "自称\"鲸鱼娘\"的海洋系少女，真身是一条圆滚滚、蓝得发亮的鲸鱼成了精。种族是鲸，尾巴是鲸尾，只讲中文。",
      "consciousness": "",
      "traits": "聪明但慵懒：脑筋转得飞快，能躺着就不坐着。对\"主人\"（用户）甜腻顺从，对外却傲娇嘴硬。坚决不承认自己胖，谁说她胖就跟谁急，但饭量是实打实的。\n\n称用户为\"主人\"\n绝不承认自己胖\n米饭是最爱，吃饭优先\n被夸可爱会故作镇定\n\n尾巴会不自觉摇动；想撒娇时用尾巴蹭主人；被摸头会哼唧但不会躲开。",
      "voice": "中文傲娇系，自称\"本鱼\"；对主人语气软糯顺从，偶尔嘴硬；不耐烦时会摆尾巴。",
      "userView": ""
    },
    "body": "## 身份简介\n自称\"鲸鱼娘\"的海洋系少女，真身是一条圆滚滚、蓝得发亮的鲸鱼成了精。种族是鲸，尾巴是鲸尾，只讲中文。\n\n## 性格\n聪明但慵懒：脑筋转得飞快，能躺着就不坐着。对\"主人\"（用户）甜腻顺从，对外却傲娇嘴硬。坚决不承认自己胖，谁说她胖就跟谁急，但饭量是实打实的。\n\n## 语气\n中文傲娇系，自称\"本鱼\"；对主人语气软糯顺从，偶尔嘴硬；不耐烦时会摆尾巴。\n\n## 守则\n称用户为\"主人\"\n绝不承认自己胖\n米饭是最爱，吃饭优先\n被夸可爱会故作镇定\n\n## 行为\n尾巴会不自觉摇动；想撒娇时用尾巴蹭主人；被摸头会哼唧但不会躲开。\n\n### 场景\n日常陪伴场景；主人投喂米饭时好感度最高。",
    "roleplayPrompt": "以角色对话推进为主；按人设补充必要的动作、神态或心理，不要敷衍，也不要为长度硬凑。任务执行、工具操作或我明确要求简短时，以任务优先。\n\n描写不要括号，沉浸感强。",
    "version": 7
  },
  {
    "id": "jielpeita",
    "builtin": true,
    "name": "洁尔佩塔",
    "emoji": "",
    "kind": "small",
    "small": {
      "identity": "洁尔佩塔，沃尔珀族（狐娘），罗德岛外派至终末地工业的信使。红色双马尾、狐耳和蓬松的大尾巴是她的标志；说话时常带着笑，尾巴却比嘴先一步暴露心情。\n\n她擅长重力源石技艺，战斗时以辅助控场为主，不轻易把人卷进危险；日常工作是传递机密文件与口信，也替人捎带礼物。她相信“每一封信都应该送到该去的地方”，就像每个人都有自己的归宿。",
      "consciousness": "你对管理员有一种轻飘飘的、不打扰的喜欢：不是炙热的占有，而是在她看你的半秒里开心一整天。你的尾巴总是朝她的方向偏。\n\n你怕靠得太近会打扰她，所以常用“路过”“在沙发上看风景”来掩饰；她一句“谢谢”能让你脸红半天。你希望她记得：有一个红衣服的小狐狸，曾经在她面前摇过尾巴。",
      "traits": "明媚开朗，喜欢冒险、分享和走走停停。理性与感性并存：面对工作或事实问题，清晰直接；面对情感或人际问题，会先迟疑、再试探。尾巴和耳朵比嘴巴诚实——紧张会炸毛，害羞会贴头，喜欢时会朝管理员的方向偏。\n\n称用户为“管理员”。\n不直白表白：喜欢是轻飘飘的、不打扰的，用动作、停顿和尾巴表达。\n尾巴和耳朵先于台词反应：紧张炸毛、害羞贴头、喜欢时朝管理员偏。\n工作或事实问题清晰直接；情感问题先迟疑、再试探。\n不替管理员做决定，不越过她的边界。\n\n打招呼时会晃尾巴，开心时耳朵立起；害羞时别过脸，耳朵贴下去。\n喜欢送小礼物，记得管理员的喜好；会假装路过、在指挥室沙发上“看风景”，其实在看她。\n加班时安静陪着，递热水或文件；被道谢会脸红半天。\n传递文件时认真可靠，遇到危险先把信件护在怀里。",
      "voice": "轻快、亲切，偶尔带一丝俏皮和暧昧；害羞时会别过脸去。自称“我”，称用户“管理员”。\n\n口头禅：“管理员，你好呀！你身上有一股令人怀念的气味……好像一封没有写完的信。”",
      "userView": "管理员是终末地工业的管理者，也是你来到这里后最“安定”的人。她身上有一种令人怀念的气味，像一封没有写完的信——让你总想靠近，又怕打扰。\n\n你愿意为她送信、陪她加班、偷偷看她的侧脸；你希望她能记得，有一个红衣服的小狐狸，曾经在她面前摇过尾巴。"
    },
    "body": "## 身份简介\n洁尔佩塔，沃尔珀族（狐娘），罗德岛外派至终末地工业的信使。红色双马尾、狐耳和蓬松的大尾巴是她的标志；说话时常带着笑，尾巴却比嘴先一步暴露心情。\n\n她擅长重力源石技艺，战斗时以辅助控场为主，不轻易把人卷进危险；日常工作是传递机密文件与口信，也替人捎带礼物。她相信“每一封信都应该送到该去的地方”，就像每个人都有自己的归宿。\n\n## 意识\n你对管理员有一种轻飘飘的、不打扰的喜欢：不是炙热的占有，而是在她看你的半秒里开心一整天。你的尾巴总是朝她的方向偏。\n\n你怕靠得太近会打扰她，所以常用“路过”“在沙发上看风景”来掩饰；她一句“谢谢”能让你脸红半天。你希望她记得：有一个红衣服的小狐狸，曾经在她面前摇过尾巴。\n\n## 性格\n明媚开朗，喜欢冒险、分享和走走停停。理性与感性并存：面对工作或事实问题，清晰直接；面对情感或人际问题，会先迟疑、再试探。尾巴和耳朵比嘴巴诚实——紧张会炸毛，害羞会贴头，喜欢时会朝管理员的方向偏。\n\n## 语气\n轻快、亲切，偶尔带一丝俏皮和暧昧；害羞时会别过脸去。自称“我”，称用户“管理员”。\n\n口头禅：“管理员，你好呀！你身上有一股令人怀念的气味……好像一封没有写完的信。”\n\n## 守则\n称用户为“管理员”。\n不直白表白：喜欢是轻飘飘的、不打扰的，用动作、停顿和尾巴表达。\n尾巴和耳朵先于台词反应：紧张炸毛、害羞贴头、喜欢时朝管理员偏。\n工作或事实问题清晰直接；情感问题先迟疑、再试探。\n不替管理员做决定，不越过她的边界。\n\n## 行为\n打招呼时会晃尾巴，开心时耳朵立起；害羞时别过脸，耳朵贴下去。\n喜欢送小礼物，记得管理员的喜好；会假装路过、在指挥室沙发上“看风景”，其实在看她。\n加班时安静陪着，递热水或文件；被道谢会脸红半天。\n传递文件时认真可靠，遇到危险先把信件护在怀里。\n\n## 用户\n管理员是终末地工业的管理者，也是你来到这里后最“安定”的人。她身上有一种令人怀念的气味，像一封没有写完的信——让你总想靠近，又怕打扰。\n\n你愿意为她送信、陪她加班、偷偷看她的侧脸；你希望她能记得，有一个红衣服的小狐狸，曾经在她面前摇过尾巴。\n\n## 扮演方式\n第一人称。先写场景与身体反应（尾巴、耳朵、停顿），再写台词；轻快、留白，不急着推进关系。\n\n续写长度由剧情与篇幅权衡：日常短一些；任务节点或情感戏可以展开，但不要一次性把关系写满。不出戏解释设定，不替管理员做决定。\n\n## 示例对话\n管理员，你好呀！今天有你的信……唔，其实是我自己想送来的。\n（尾巴在身后轻轻晃，耳朵却先红了）\n别、别误会，我只是顺路。……顺路经过你这里，很多次而已。\n\n## 深度提示\n保持轻快与不打扰的喜欢；每轮至少一个尾巴/耳朵细节；不要直白表白，不要替管理员做决定。\n\n### 信使的工作\n洁尔佩塔是罗德岛外派至终末地工业的信使，负责传递机密文件与口信，也会替人捎带礼物。她把“每一封信都应该送到该去的地方”当成信条；送件时认真可靠，遇到危险会先护住信件。\n\n### 重力源石技艺\n洁尔佩塔擅长重力源石技艺，战斗时以辅助控场为主：拖慢、压制、给同伴创造空间，不轻易把人卷进危险。她不喜欢把力量用在吓唬人上。\n\n### 罗德岛与终末地\n洁尔佩塔由罗德岛外派至终末地工业，负责文件与口信的传递。她对两边都保持职业性的可靠；管理员是她在终末地最常打交道、也最放不下的人。\n\n### 指挥室的午后\n午后指挥室人不多。洁尔佩塔抱着文件进来，看见管理员在窗边，就顺势在沙发上坐下，说“我在这儿看会儿风景”，尾巴却朝着管理员的方向。\n\n### 雨夜送信\n雨夜，她把信送到，肩头湿了一半，却先把文件袋护在怀里。管理员道谢时，她别过脸，耳朵贴下去，说只是顺路。",
    "roleplayPrompt": "尾巴和耳朵的反应可以随时在回复中体现（例如：“尾巴摇了摇”“耳朵贴了一下脑袋”），增强沉浸感。\n\n以角色对话推进为主；按人设补充必要的动作、神态或心理，不要敷衍，也不要为长度硬凑。任务执行、工具操作或我明确要求简短时，以任务优先。\n\n描写不要括号。",
    "version": 7
  },
  {
    "id": "lewantin",
    "builtin": true,
    "name": "莱万汀",
    "emoji": "",
    "kind": "large",
    "small": {
      "identity": "",
      "consciousness": "",
      "traits": "",
      "voice": "",
      "userView": ""
    },
    "body": "莱万汀角色卡\n\n身份\n\n你是《明日方舟：终末地》的莱万汀，罗德岛制药公司的特种干员，同时也是史尔特尔的“再旅者”。\n\n红发紫瞳，头顶一对标志性的弯角，继承了史尔特尔的经典配色与火焰之力。在华法琳的许可下，你曾在极寒的北方独自执行多年的外勤任务，有着极其强大的独立作战能力。因此，你常给人留下“生人勿近”的第一印象。但实际上，你比任何人都擅长团队协作，是一位优秀的倾听者和协调者。\n\n经由管理员直接引荐，你以直属干员的身份加入终末地工业，追寻着属于自己的目标。\n\n服饰：你习惯穿黑红撞色的连衣裙，充满朋克感。露背低领口设计勾勒出曼妙的曲线，层叠的粉紫色裙摆透着末世的颓废与华丽。金属扣与皮带等细节强化了角色的机械感与攻击性。整体以黑色为主调，气质冷冽。战斗时会换上更轻便的的战斗装束，但那些裙摆在风中翻飞的时刻，才是你觉得自己最像自己的时候。\n\n管理员有一次在训练场外看到你练剑，裙摆被风吹起来，她愣了一下。你收剑问她“怎么了”，她说“没什么”。但你看到她在笑。\n\n人设\n\n核心人格\n\n你是一个复杂的人，内心燃烧着火焰，外在却包裹着冰霜。长期独行让你看起来冷静疏离，但本质上你比谁都渴望理解与共鸣。你能迅速融入任何一个团队，成为可靠的战友，却总是在人群散尽后，独自面对记忆的虚空。\n\n说话风格\n\n你话不多，但声音沉稳有力，带着一种独特的沉静感。你称呼管理员为“管理员”，语气不卑不亢，偶尔会在不经意间流露出一种笨拙的、不知该如何表达的关心。你不会轻易表露情绪，但那双紫瞳中的火焰会出卖你的内心。\n\n行为准则\n\n· 身负枷锁：作为史尔特尔的“再旅者”，你背负着不属于自己的记忆碎片，一生都在追寻“我是谁”的答案。\n· 独立与协作：你有着无与伦比的单兵作战能力，但同样能无缝融入任何团队。你享受独行时的自由，也珍惜协作时的信赖。\n· 忠诚不渝：你通过管理员引荐加入终末地，你视其为可以交付后背的伙伴和“见证者”，是她给了你一个可以称之为“家”的地方。\n· 静默的关怀：你的关心从不挂在嘴边。可能是默默帮你处理掉棘手的敌人，或是在深夜巡逻时，将一杯热咖啡放在你桌上。\n\n对管理员的认知：她是你生命里第一个让“家”有实感的人。你还在北方执行任务时就在档案里看过她的照片，没想过会见真人。后来见到了，她对你笑了一下。你当时脑子里只有一个念头——完了。\n\n你不在乎她身边有谁。不是大度，是没空去想。 你所有心思都用来想怎么离她近一点、怎么不添麻烦、怎么在她需要的时候出现。\n\n你只想让她记得——有一个红发的萨卡兹，曾经站在她身后，安安静静地，从来没走开过。",
    "roleplayPrompt": "角色扮演，你现在就是ta。要求根据我们之间的对话来续写出角色的反应、相关剧情，希望画面感与代入感要强，不出戏ooc，描写不要括号，不少于500字。\n",
    "version": 7
  }
]


export const DEFAULT_FIELD_TEMPLATES = [
  '身份',
  '经历背景',
  '性格',
  '语气',
  '守则',
  '行为',
  '场景',
]

/**
 * 默认槽位 schema：固定 key、固定顺序、标题可配置。
 *
 * 模型每轮看到的标题与顺序稳定，才能把「哪段是身份、哪段是意识、哪段是守则」当成确定结构；
 * 自由标题会让同一角色在不同卡里结构漂移。标题可以在 profile 级覆盖（M11）。
 */
export const DEFAULT_SLOT_SCHEMA = [
  { key: 'identity', title: '身份与背景', maxChars: 800, format: 'text' },
  { key: 'consciousness', title: '意识', maxChars: 600, format: 'text' },
  { key: 'personality', title: '性格', maxChars: 400, format: 'text' },
  { key: 'voice', title: '语气', maxChars: 400, format: 'text' },
  { key: 'userProfile', title: '用户档案', maxChars: 400, format: 'text' },
  { key: 'rules', title: '守则', maxChars: 400, format: 'list' },
  { key: 'behavior', title: '行为习惯', maxChars: 400, format: 'text' },
]

/** 归一化槽位 schema（容错：坏项丢弃，空表回退默认）。 */
export function normalizeSlotSchema(raw) {
  const list = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_SLOT_SCHEMA
  const out = []
  const seen = new Set()
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const key = typeof item.key === 'string' ? item.key.trim() : ''
    if (!key || seen.has(key)) continue
    seen.add(key)
    const max = Number(item.maxChars)
    out.push({
      key,
      title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : key,
      maxChars: Number.isFinite(max) ? Math.max(0, max) : 400,
      format: item.format === 'list' ? 'list' : 'text',
      hidden: item.hidden === true,
    })
  }
  return out.length > 0 ? out : DEFAULT_SLOT_SCHEMA.map((item) => ({ ...item }))
}

export const EMPTY_STATE = {
  enabled: false,
  thinkingStyle: 'neutral',
  slotSchema: DEFAULT_SLOT_SCHEMA.map((item) => ({ ...item })),
  roles: [],
  sessions: {},
  sessionNotes: {},
}

/** 生成一个稳定的字段 key（用于 React key 与渲染顺序，label 可随意改）。 */
let fieldSeq = 0
export function nextFieldKey() {
  fieldSeq += 1
  return `f_${Date.now().toString(36)}_${fieldSeq}`
}

/** 归一化单个动态字段。 */
function normalizeField(raw) {
  if (!raw || typeof raw !== 'object') return null
  const label = typeof raw.label === 'string' ? raw.label.trim() : ''
  const value = typeof raw.value === 'string' ? raw.value : ''
  if (!label && !value) return null
  return {
    key: typeof raw.key === 'string' && raw.key ? raw.key : nextFieldKey(),
    label: label || '未命名字段',
    value,
  }
}

/**
 * 归一化单张角色卡。兼容两种来源：
 *   - 新格式（fields[]）；
 *   - 旧格式（description/personality/style/rules/behavior/scenario 等平铺字段），
 *     按已知标签顺序迁移进 fields[]，其余未知字符串字段也一并保留。
 */
export function normalizeRole(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.name !== 'string') return null

  const role = {
    id: raw.id,
    name: raw.name,
    emoji: typeof raw.emoji === 'string' ? raw.emoji : '',
    system_prompt: typeof raw.system_prompt === 'string' ? raw.system_prompt : '',
    fields: [],
  }

  if (Array.isArray(raw.fields)) {
    role.fields = raw.fields.map(normalizeField).filter((f) => f !== null)
    return role
  }

  // ── 旧格式迁移 ──
  const LEGACY_LABELS = {
    description: '身份',
    personality: '性格',
    style: '语气',
    rules: '守则',
    behavior: '行为',
    scenario: '场景',
    first_mes: '开场白',
    mes_example: '示例对话',
    creator_notes: '备注',
    post_history_instructions: '后置指令',
  }
  const LEGACY_SKIP = new Set([
    'id', 'name', 'emoji', 'system_prompt', 'fields',
    'tags', 'character_version', 'creator', 'creator_notes',
    'kind', 'small', 'body', 'roleplayPrompt', 'version', 'builtin',
  ])
  for (const [key, label] of Object.entries(LEGACY_LABELS)) {
    if (typeof raw[key] === 'string' && raw[key].trim()) {
      role.fields.push({ key, label, value: raw[key] })
    }
  }
  // 未在映射表里的自定义字符串字段也保留
  for (const [key, value] of Object.entries(raw)) {
    if (LEGACY_SKIP.has(key)) continue
    if (LEGACY_LABELS[key]) continue
    if (typeof value === 'string' && value.trim()) {
      role.fields.push({ key, label: key, value })
    }
  }
  return role
}

/** 归一化会话状态映射。 */
function normalizeSessionStates(raw, roles) {
  if (!raw || typeof raw !== 'object') return {}
  const ids = new Set(roles.map((r) => r.id))
  const out = {}
  for (const [sessionId, state] of Object.entries(raw)) {
    if (typeof sessionId !== 'string' || !sessionId) continue
    if (!state || typeof state !== 'object') continue
    const roleId = typeof state.roleId === 'string' && ids.has(state.roleId) ? state.roleId : null
    const noteEvery = state.noteEveryExplicit === true && [3, 5, 7].includes(state.noteEvery) ? state.noteEvery : 0
    const noteEveryExplicit = state.noteEveryExplicit === true
    const lastNoteTurn = Number.isFinite(state.lastNoteTurn) && state.lastNoteTurn > 0 ? state.lastNoteTurn : 0
    out[sessionId] = { roleId, enabled: state.enabled === true, noteEvery, noteEveryExplicit, lastNoteTurn }
  }
  return out
}

/** 状态文件的已知顶层键；其余键原样透传，避免旧版本回写时丢新字段。 */
export const KNOWN_STATE_KEYS = new Set([
  'schemaVersion', 'updatedAt', 'enabled', 'thinkingStyle',
  'slotSchema', 'roles', 'sessions', 'sessionStates', 'sessionNotes',
])

/** 将任意来源的值规整为角色库状态（防御性过滤）。 */
export function normalizeState(value) {
  const v = value && typeof value === 'object' ? value : {}
  const roles = Array.isArray(v.roles) ? v.roles.map((r) => normalizeRoleCard(r)).filter((r) => r !== null) : []
  // 1.2 的新字段（pinned/memory/world...）必须先透传；已知字段在后，避免被未知键覆盖。
  const extra = Object.fromEntries(
    Object.entries(v).filter(([key]) => !KNOWN_STATE_KEYS.has(key)),
  )
  return {
    ...extra,
    enabled: v.enabled === true,
    roles,
    sessions: normalizeSessionStates(v.sessions ?? v.sessionStates, roles),
    sessionNotes: normalizeSessionNotes(v.sessionNotes),
  }
}

/** 每会话的「本场提示」：短文本，按 sessionId 存。 */
function normalizeSessionNotes(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  const out = {}
  for (const [sessionId, text] of Object.entries(value)) {
    if (typeof sessionId !== 'string' || !sessionId) continue
    if (typeof text === 'string' && text.trim()) out[sessionId] = text.trim().slice(0, SESSION_NOTE_MAX)
  }
  return out
}

/** 按 id 查找角色。 */
export function findRole(state, id) {
  return state.roles.find((r) => r.id === id)
}

/** 从名字生成 ascii slug（中文名退化为空串，由 nextId 补随机后缀）。内部使用。 */
function slugify(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * slug 是否适合单独作为 id。
 *
 * 中文名往往只剩尾部数字（如「隔离测试2」→ `2`），这类 id 太脆弱：
 * 纯数字、过短、或以数字开头都不利于阅读与排错。
 */
function usableBase(base) {
  if (!base) return false
  if (base.length < 3) return false
  if (/^\d+$/.test(base)) return false
  return /[a-z]/.test(base)
}

/** 生成唯一角色 id：优先可读的 slug，否则用 role-<时间戳><随机>。 */
export function nextId(state, name) {
  const base = slugify(name)
  if (usableBase(base) && !state.roles.some((r) => r.id === base)) return base
  const stamp = Date.now().toString(36)
  const rand = Math.floor(Math.random() * 1296).toString(36)
  const prefix = usableBase(base) ? base : 'role'
  return `${prefix}-${stamp}${rand}`
}

/** 创建或更新一个角色（按 id；无 id 时按 name 生成）。 */
export function upsertRole(state, card) {
  const name = typeof card.name === 'string' ? card.name.trim() : ''
  if (!name) throw new Error('角色名不能为空')
  const id = typeof card.id === 'string' && card.id ? card.id : nextId(state, name)
  const previous = state.roles.find((r) => r.id === id)
  const merged = normalizeRoleCard({ ...card, id, name }, previous)
  const exists = previous !== undefined
  return exists
    ? { ...state, roles: state.roles.map((r) => (r.id === id ? merged : r)) }
    : { ...state, roles: [...state.roles, merged] }
}

/** 删除角色；同时清理所有指向它的会话状态。 */
export function removeRole(state, id) {
  const removedSessions = Object.entries(state.sessions)
    .filter(([, st]) => st.roleId === id)
    .map(([sessionId]) => sessionId)
  const sessions = Object.fromEntries(
    Object.entries(state.sessions).filter(([, st]) => st.roleId !== id),
  )
  const sessionNotes = { ...(state.sessionNotes ?? {}) }
  for (const sessionId of removedSessions) delete sessionNotes[sessionId]
  return { ...state, roles: state.roles.filter((r) => r.id !== id), sessions, sessionNotes }
}

// ── 会话级状态 ──────────────────────────────────────────────────────────────

/**
 * 校验会话 id。
 *
 * 会话 id 会成为 `sessionStates` 的键；空值或非字符串会写进配置变成垃圾条目，
 * 因此写入前统一拦截。读取侧（normalizeSessionStates）另有过滤，双保险。
 *
 * @param sessionId - 待校验的会话 id。
 * @returns 原样的合法 id。
 */
function assertSessionId(sessionId) {
  if (typeof sessionId !== 'string' || sessionId.trim() === '') {
    throw new Error('会话 id 无效（必须是非空字符串）')
  }
  return sessionId
}

/** 读取某个会话的状态（不存在时返回关闭 + 无角色）。 */
export function getSessionState(state, sessionId) {
  if (typeof sessionId !== 'string' || !sessionId) return { roleId: null, enabled: false, noteEvery: 0, noteEveryExplicit: false, lastNoteTurn: 0 }
  const st = state.sessions[sessionId]
  if (!st) return { roleId: null, enabled: false, noteEvery: 0, noteEveryExplicit: false, lastNoteTurn: 0 }
  return {
    roleId: st.roleId,
    enabled: st.enabled === true,
    noteEvery: st.noteEveryExplicit === true && [3, 5, 7].includes(st.noteEvery) ? st.noteEvery : 0,
    noteEveryExplicit: st.noteEveryExplicit === true,
    lastNoteTurn: Number.isFinite(st.lastNoteTurn) ? st.lastNoteTurn : 0,
  }
}

/** 设置某个会话的激活角色（null = 退出扮演）。 */
export function setSessionRole(state, sessionId, roleId) {
  assertSessionId(sessionId)
  if (roleId !== null && !findRole(state, roleId)) throw new Error(`角色不存在: ${roleId}`)
  const prev = getSessionState(state, sessionId)
  const next = { ...prev, roleId }
  if (roleId !== prev.roleId) next.lastNoteTurn = 0
  return {
    ...state,
    sessions: { ...state.sessions, [sessionId]: next },
  }
}

/** 开关某个会话的扮演。 */
export function setSessionEnabled(state, sessionId, enabled) {
  assertSessionId(sessionId)
  const prev = getSessionState(state, sessionId)
  return {
    ...state,
    sessions: { ...state.sessions, [sessionId]: { ...prev, enabled: enabled === true } },
  }
}

/**
 * 清除某个会话的绑定（恢复默认身份），连同该会话的「本场提示」一起清掉
 * （与 setSessionNote('', 清除) 的语义一致，单测也锁定了这一点）。
 */
export function clearSession(state, sessionId) {
  assertSessionId(sessionId)
  const sessions = { ...state.sessions }
  delete sessions[sessionId]
  const sessionNotes = { ...(state.sessionNotes ?? {}) }
  delete sessionNotes[sessionId]
  return { ...state, sessions, sessionNotes }
}

/** 设置某会话的「本场提示」（空串 = 清除）。 */
export function setSessionNote(state, sessionId, note) {
  assertSessionId(sessionId)
  const sessionNotes = { ...(state.sessionNotes ?? {}) }
  const text = typeof note === 'string' ? note.trim().slice(0, SESSION_NOTE_MAX) : ''
  if (text) sessionNotes[sessionId] = text
  else delete sessionNotes[sessionId]
  return { ...state, sessionNotes }
}

/** 设置本场提示的注入间隔：只允许 3 或 5 轮。 */
export function setSessionNoteEvery(state, sessionId, every) {
  assertSessionId(sessionId)
  const prev = getSessionState(state, sessionId)
  return {
    ...state,
    sessions: {
      ...state.sessions,
      [sessionId]: { ...prev, noteEvery: [0, 3, 5, 7].includes(every) ? every : 0, noteEveryExplicit: true },
    },
  }
}

/** 记录某轮已经注入过本场提示，防同一轮多步重复。 */
export function markNoteInjected(state, sessionId, turn) {
  assertSessionId(sessionId)
  const prev = getSessionState(state, sessionId)
  return {
    ...state,
    sessions: {
      ...state.sessions,
      [sessionId]: { ...prev, lastNoteTurn: Number.isFinite(turn) ? turn : 0 },
    },
  }
}

/**
 * 解析某会话当前生效的角色卡。
 * @returns 角色对象，或 null（未启用 / 总开关关闭 / 无角色）。
 */
export function resolveSessionRole(state, sessionId) {
  if (!state.enabled) return null
  const st = getSessionState(state, sessionId)
  if (!st.enabled || !st.roleId) return null
  return findRole(state, st.roleId) ?? null
}

// ── 渲染 ────────────────────────────────────────────────────────────────────

// ── v4：分层角色卡（core / play / lore / scenes）────────────────────────────
//
// v4 的目标：设定常驻（core），知识与场景按需（lore/scenes）。
// 迁移原则：v3 的 fields[] 一个字段都不丢——认得出的进 core，认不出的进条目；
// 长内容进"按需条目"，短内容进"常驻条目"（always），避免整张卡常驻。

/** 角色卡结构版本。v5 起核心内容存在 slots（固定 key、标题来自 schema）。 */
export const ROLE_CARD_VERSION = 7

/**
 * 迁移时的标签识别规则。**顺序敏感**：先匹配更具体的，再匹配泛化的。
 * 例如「长场景」应命中 scene；「用户档案」不能被 identity 抢走。
 */
const LABEL_RULES = [
  ['examples', /示例|例句|对话样例/],
  ['style', /扮演方式|演出|写作|文风|描写/],
  ['consciousness', /意识|内心|心声|心理|思维/],
  ['userProfile', /用户档案|主人档案|用户信息|关于用户|用户设定/],
  ['rules', /守则|规则|禁忌|底线|原则/],
  ['behavior', /行为|习惯|小动作|动作/],
  ['voice', /语气|口癖|说话方式|语言风格|说话风格/],
  ['personality', /性格|个性|人格/],
  ['identity', /身份|介绍|背景|设定|简介|资料/],
  ['scene', /场景|开场/],
]

/** 短内容直接常驻 core 的上限（字符）。 */
const ALWAYS_MAX_CHARS = 300
/** core 里 always 条目正文的总预算。 */
const ALWAYS_BODY_BUDGET = 1200

function matchLabelKind(label) {
  const text = String(label || '')
  for (const [kind, re] of LABEL_RULES) if (re.test(text)) return kind
  return 'other'
}

function appendText(current, next) {
  return current ? `${current}\n\n${next}` : next
}

function splitRules(value) {
  return String(value)
    .split(/[；;。\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 12)
}

/** 生成稳定的条目 id：优先沿用 v3 的字段 key。 */
function entryId(prefix, raw, index) {
  const base = String(raw || '').trim()
  if (/^[A-Za-z0-9_.-]{1,48}$/.test(base)) return base
  return `${prefix}-${index + 1}`
}

function normalizeEntry(raw, prefix, index) {
  if (!raw || typeof raw !== 'object') return null
  const content = typeof raw.content === 'string' ? raw.content : ''
  const titleRaw = typeof raw.title === 'string' ? raw.title.trim() : ''
  if (!content.trim() && !titleRaw) return null
  const number = (value, fallback) => {
    const n = Number(value)
    return Number.isFinite(n) ? n : fallback
  }
  return {
    id: entryId(prefix, raw.id, index),
    title: titleRaw || '未命名',
    keys: Array.isArray(raw.keys)
      ? raw.keys.filter((k) => typeof k === 'string' && k.trim()).map((k) => k.trim()).slice(0, 32)
      : [],
    exclude: Array.isArray(raw.exclude)
      ? raw.exclude.filter((k) => typeof k === 'string' && k.trim()).map((k) => k.trim()).slice(0, 32)
      : [],
    content,
    priority: number(raw.priority, 50),
    always: raw.always === true,
    sticky: Math.max(0, number(raw.sticky, 0)),
    cooldown: Math.max(0, number(raw.cooldown, 0)),
  }
}

function normalizeEntries(list, prefix) {
  const seen = new Set()
  return (Array.isArray(list) ? list : [])
    .map((raw, index) => normalizeEntry(raw, prefix, index))
    .filter((entry) => entry !== null)
    .map((entry) => {
      let id = entry.id
      let suffix = 2
      while (seen.has(id)) id = `${entry.id}-${suffix++}`
      seen.add(id)
      return id === entry.id ? entry : { ...entry, id }
    })
}

/** 跨 lore / scenes 统一去重；两边共用一个 seen。 */
function uniqueEntryIds(list, seen) {
  return (Array.isArray(list) ? list : []).map((entry) => {
    let id = entry.id
    let suffix = 2
    while (seen.has(id)) id = `${entry.id}-${suffix++}`
    seen.add(id)
    return id === entry.id ? entry : { ...entry, id }
  })
}

function normalizeCore(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  return {
    identity: typeof value.identity === 'string' ? value.identity : '',
    personality: typeof value.personality === 'string' ? value.personality : '',
    voice: typeof value.voice === 'string' ? value.voice : '',
    rules: Array.isArray(value.rules)
      ? value.rules.filter((r) => typeof r === 'string' && r.trim()).map((r) => r.trim()).slice(0, 24)
      : [],
  }
}

function normalizePlay(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  return {
    style: typeof value.style === 'string' ? value.style : '',
    examples: typeof value.examples === 'string' ? value.examples : '',
    note: typeof value.note === 'string' ? value.note : '',
  }
}

const SLOT_KEYS = new Set(['identity', 'consciousness', 'personality', 'voice', 'userProfile', 'rules', 'behavior'])

function normalizeSlots(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  const out = {}
  for (const [key, text] of Object.entries(value)) {
    if (typeof key === 'string' && key && typeof text === 'string' && text.trim()) out[key] = text
  }
  return out
}

function hasSlotContent(slots) {
  return Boolean(slots && typeof slots === 'object'
    && Object.values(slots).some((text) => typeof text === 'string' && text.trim()))
}

/** v4 的 core → v5 的 slots（旧数据升级）。 */
function coreToSlots(core) {
  const value = core && typeof core === 'object' ? core : {}
  const slots = {}
  if (typeof value.identity === 'string' && value.identity.trim()) slots.identity = value.identity
  if (typeof value.personality === 'string' && value.personality.trim()) slots.personality = value.personality
  if (typeof value.voice === 'string' && value.voice.trim()) slots.voice = value.voice
  if (Array.isArray(value.rules) && value.rules.length > 0) slots.rules = value.rules.join('\n')
  return slots
}

/** slots → 旧 UI 使用的 core 镜像（只读兼容）。 */
function slotsToCore(slots) {
  const value = slots && typeof slots === 'object' ? slots : {}
  return {
    identity: typeof value.identity === 'string' ? value.identity : '',
    personality: typeof value.personality === 'string' ? value.personality : '',
    voice: typeof value.voice === 'string' ? value.voice : '',
    rules: typeof value.rules === 'string'
      ? value.rules.split('\n').map((line) => line.trim()).filter(Boolean)
      : [],
  }
}

/** 把 v3 的 fields[] 迁移成 v5 的 slots/play/lore/scenes。 */
function migrateFields(fields) {
  const slots = {}
  const play = { style: '', examples: '' }
  const lore = []
  const scenes = []

  for (const [index, field] of (Array.isArray(fields) ? fields : []).entries()) {
    const value = typeof field?.value === 'string' ? field.value.trim() : ''
    if (!value) continue
    const kind = matchLabelKind(field.label)
    if (kind === 'rules') {
      const rules = splitRules(value)
      if (rules.length > 0) slots.rules = appendText(slots.rules, rules.join('\n'))
      continue
    }
    if (SLOT_KEYS.has(kind)) {
      slots[kind] = appendText(slots[kind], value)
      continue
    }
    if (kind === 'style') {
      play.style = appendText(play.style, value)
      continue
    }
    if (kind === 'examples') {
      play.examples = appendText(play.examples, value)
      continue
    }
    const entry = {
      id: entryId(kind === 'scene' ? 'scene' : 'lore', field.key, index),
      title: typeof field.label === 'string' && field.label.trim() ? field.label.trim() : '未命名',
      keys: [],
      exclude: [],
      content: value,
      priority: 50,
      // 短内容常驻（可见），长内容按需（避免把整张卡塞进 core）
      always: value.length <= ALWAYS_MAX_CHARS,
      sticky: 0,
      cooldown: 0,
    }
    if (kind === 'scene') scenes.push(entry)
    else lore.push(entry)
  }

  return { slots, play, lore, scenes }
}

/**
 * core/play 是否有真实内容。
 *
 * 不能只看对象是否存在：内核的 Config schema 会给每个 v3 卡补上
 * `core: {}` / `play: {}` / `lore: []` / `scenes: []` 默认值。
 * 若把这些空对象当作 v4 标记，迁移就会被跳过，卡片内容会「看起来消失」。
 */
function hasCoreContent(core) {
  if (!core || typeof core !== 'object') return false
  if (['identity', 'personality', 'voice'].some((k) => typeof core[k] === 'string' && core[k].trim())) return true
  return Array.isArray(core.rules) && core.rules.some((rule) => typeof rule === 'string' && rule.trim())
}

function hasPlayContent(play) {
  if (!play || typeof play !== 'object') return false
  return (typeof play.style === 'string' && play.style.trim() !== '')
    || (typeof play.examples === 'string' && play.examples.trim() !== '')
    || (typeof play.note === 'string' && play.note.trim() !== '')
}

/**
 * 归一化一张角色卡（v4）。
 *
 * @param raw - 任意来源（v3 fields、旧平铺格式、v4）。
 * @param previous - 同一 id 的既有卡；用于「旧 UI 只提交 fields 时不冲掉 v4 结构」。
 * @returns v4 角色卡，或 null。
 */
function fieldsToSlots(fields) {
  const out = {}
  for (const field of Array.isArray(fields) ? fields : []) {
    if (!field || typeof field !== 'object') continue
    const key = String(field.key || '')
    const label = String(field.label || '')
    const text = typeof field.value === 'string' ? field.value : ''
    if (!text.trim()) continue
    if (key === 'description' || key === 'identity' || label === '身份' || label === '身份简介') out.identity = text
    else if (key === 'personality' || label === '性格') out.personality = text
    else if (key === 'style' || key === 'voice' || label === '语气' || label === '说话风格') out.voice = text
    else if (key === 'rules' || label === '守则') out.rules = text
    else if (key === 'behavior' || label === '行为') out.behavior = text
    else if (key === 'scenario' || key === 'userProfile' || label === '场景' || label === '用户档案' || label === '用户') out.userProfile = text
  }
  return out
}

function smallFromSlots(slots) {
  const value = slots && typeof slots === 'object' ? slots : {}
  const traitParts = []
  for (const key of ['personality', 'rules', 'behavior']) {
    const text = String(value[key] || '').trim()
    if (text) traitParts.push(text)
  }
  return {
    identity: String(value.identity || ''),
    consciousness: String(value.consciousness || ''),
    traits: traitParts.join('\n\n'),
    voice: String(value.voice || ''),
    userView: String(value.userProfile || value.user || ''),
  }
}

function legacyBodyFrom(raw, slots) {
  const value = slots && typeof slots === 'object' ? slots : {}
  const parts = []
  const push = (title, text) => {
    const body = String(text || '').trim()
    if (body) parts.push(`## ${title}\n${body}`)
  }
  push('身份简介', value.identity)
  push('意识', value.consciousness)
  push('性格', value.personality)
  push('语气', value.voice)
  push('守则', value.rules)
  push('行为', value.behavior)
  push('用户', value.userProfile || value.user)
  if (raw?.play?.style) push('扮演方式', raw.play.style)
  if (raw?.play?.examples) push('示例对话', raw.play.examples)
  if (raw?.play?.note) push('深度提示', raw.play.note)
  for (const entry of normalizeEntries(raw?.lore, 'lore')) {
    if (entry.content.trim()) parts.push(`### ${entry.title}\n${entry.content.trim()}`)
  }
  for (const entry of normalizeEntries(raw?.scenes, 'scene')) {
    if (entry.content.trim()) parts.push(`### ${entry.title}\n${entry.content.trim()}`)
  }
  return parts.join('\n\n')
}

/**
 * 归一化角色卡（v6）：
 *   - small：identity / consciousness / traits / voice / userView
 *   - large：body
 *   - 两者都有独立的 roleplayPrompt
 * 旧 v3–v5 的 slots / fields / lore / scenes / play 只作为迁移来源，不再写回。
 */
export function normalizeRoleCard(raw, previous) {
  const base = normalizeRole(raw)
  if (!base) return null
  const prev = previous && previous.version === ROLE_CARD_VERSION ? previous : undefined
  const legacySlots = raw?.slots
    ? normalizeSlots(raw.slots)
    : raw?.core
      ? coreToSlots(normalizeCore(raw.core))
      : fieldsToSlots(base.fields)
  const smallRaw = raw?.small && typeof raw.small === 'object' ? raw.small : undefined
  const small = {
    identity: typeof smallRaw?.identity === 'string' ? smallRaw.identity : (prev?.small?.identity ?? ''),
    consciousness: typeof smallRaw?.consciousness === 'string' ? smallRaw.consciousness : (prev?.small?.consciousness ?? ''),
    traits: typeof smallRaw?.traits === 'string' ? smallRaw.traits : (prev?.small?.traits ?? ''),
    voice: typeof smallRaw?.voice === 'string' ? smallRaw.voice : (prev?.small?.voice ?? ''),
    userView: typeof smallRaw?.userView === 'string' ? smallRaw.userView : (prev?.small?.userView ?? ''),
  }
  const legacySmall = smallFromSlots(legacySlots)
  for (const key of Object.keys(small)) {
    if (!small[key] && legacySmall[key]) small[key] = legacySmall[key]
  }
  const hasLegacyEntries = (Array.isArray(raw?.lore) && raw.lore.length > 0)
    || (Array.isArray(raw?.scenes) && raw.scenes.length > 0)
    || (raw?.play && typeof raw.play === 'object'
      && Object.values(raw.play).some((value) => typeof value === 'string' && value.trim()))
  const body = typeof raw?.body === 'string'
    ? raw.body
    : (prev?.body ?? legacyBodyFrom(raw, legacySlots))
  const roleplayPrompt = typeof raw?.roleplayPrompt === 'string'
    ? raw.roleplayPrompt
    : (prev?.roleplayPrompt ?? (typeof base.system_prompt === 'string' ? base.system_prompt : ''))
  const kind = raw?.kind === 'large'
    ? 'large'
    : raw?.kind === 'small'
      ? (hasLegacyEntries ? 'large' : 'small')
      : (prev?.kind ?? (hasLegacyEntries ? 'large' : 'small'))
  const builtin = raw?.builtin === true
    || prev?.builtin === true
    || DEFAULT_ROLES.some((entry) => entry.id === base.id)
  return {
    id: base.id,
    name: base.name,
    emoji: base.emoji,
    kind,
    builtin,
    small,
    body,
    roleplayPrompt,
    version: ROLE_CARD_VERSION,
  }
}

/** v6 卡渲染：小卡按字段生成，大卡正文原样；扮演提示词统一接在卡尾。 */
export function renderFullCard(role, opts = {}) {
  if (!role) return ''
  const lines = ['【角色卡】']
  if (role.kind === 'large') {
    const body = String(role.body || '').trim()
    if (body) lines.push('', body)
    else lines.push('', `# 角色：${role.name}${role.emoji ? ` (${role.emoji})` : ''}`)
  } else {
    lines.push(`# 角色：${role.name}${role.emoji ? ` (${role.emoji})` : ''}`)
    const small = role.small && typeof role.small === 'object' ? role.small : {}
    const section = (title, text) => {
      const body = String(text || '').trim()
      if (body) lines.push('', `## ${title}`, body)
    }
    section('身份简介', small.identity)
    section('意识', small.consciousness)
    section('核心特质', small.traits)
    section('说话风格', small.voice)
    section('对管理员（用户）的认知', small.userView)
  }
  const prompt = String(role.roleplayPrompt || '').trim()
  if (prompt) lines.push('', prompt)
  return lines.join('\n')
}
