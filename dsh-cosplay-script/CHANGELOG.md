# Changelog

## 2.1.2（2026-12-28）

- 插件管理器显示自定义图标。

## 2.1.1（2026-12-28）

- 适配 DSH v0.4.0-rc.1 版本。

## 2.1.0（2026-12-14）

**适配 DSH 0.3.0-rc.1（修三处静默降级），并去掉多余的工具依赖。**

- 会话列表：优先走宿主原生的 `sessionController.list()`（与侧栏同一份 `SessionSummary`，
  标题来自 `projections.values.title`，零额外 IO）。0.3.0 移除了
  `sessionProjectionCache.cachedSnapshot()/cachedPredecessorTitle()`，旧的兜底路径改用
  `sessionProjections.getProjectionsFromCache(header, ['title'])`，旧缓存服务仅作 0.2.x 兜底。
- 观察租约：0.3.0 的 `SessionObservation` 只有 `[Symbol.dispose]()`（没有 `release()`），
  旧的 `lease?.release?.()` 是空操作、每次读标题都泄漏一个 pin。现在优先 `data.readEvents()`，
  兜底 `events`，finally 用 `Symbol.dispose` 释放。
- 角色卡注入：0.3.0 的 `AssembleContext` 带 `session`，优先读 `assembly.session.id`，
  退回 `assembly.scope.id`（0.2.x）。
- 诊断：`cardText` 命中渲染缓存时也记 `cardSeen`，修掉每轮误报「角色卡 context 未进入本次请求」。
- 读日志兜底的首条用户消息：0.3.0 的 `user/message` 事件 data 就是 UserMessage 本体
  （`data.content`），原代码读 `data.message.content` 恒为空；两种形状都兼容。
- 客户端：`mutate` 在传输失败时抛错（不再把失败提示成「已保存」「已开启」）；
  新建同名角色不再误把旧卡当成刚保存的卡；设置页打开时不再自动删除失效绑定，
  改为提示 + 显式「清理失效绑定」按钮。
- 工程：`inject` 去掉已不再使用的 `tools` 服务；删除 `src/tools-lite.js`；
  设置页 section 注册改用原生 `order`；`clearSession` 注释与行为对齐（会清本场提示）。

## 2.0.1（2026-11-30）

- **深度对话预设内置**：`roleplay-deep`（角色扮演_深度）现在由插件自己的 `cordis.patch.yml` 插入，安装即用，不再依赖单独的 preset bundle。

- README 移除“手动安装 preset bundle”的说明。


## 2.0.0（2026-11-30）

- 状态文件 v2：`sessions` 为 canonical，旧 `sessionStates` 读时迁移。

- 卡模型升到 v7，新增 `builtin` 标记；默认卡/用户卡分组不再靠猜。

- 本场提示暂时下线（UI 与注入关闭，数据保留）；v5 带 lore/scenes/play 的卡迁为 large，避免条目丢失。

- 默认三卡同步当前蓝色大肥鱼/洁尔佩塔/莱万汀内容；角色库列表独立滚动。

- 角色库改为小卡/大卡切换，默认角色与「我的角色」分组。

- 设置页新增「查看实际注入」：只读预览角色卡 context 与本场提示最终文本。

- 本场提示（小卡）：方向词 + 无/3/5/7 轮间隔（默认无，旧会话迁移为无），第 2 轮起作为独立隐藏 runtime-context 注入；本场提示不再拼进角色卡 context，避免改提示重发整卡；`lastNoteTurn` 持久化，换卡重置。

- **新卡模型 v6**：小卡 `kind: small`（身份/意识/特质/语气/用户认知），大卡 `kind: large`（自由正文），两者都有独立 `roleplayPrompt`。
- 卡走 `cosplay:card` 隐藏 runtime context，标准/深度统一；不再注册 `cosplay:core` section。
- 删除思考风格、玩法字段、槽位 schema、条目/召回 UI；旧 slots/fields/lore/scenes/play 只作为迁移来源。
- 设置页重做：小卡表单 / 大卡正文 / 每卡独立的扮演提示词 / 简化会话绑定。
- 大卡不做模板、大纲、固定字段；当前场景由用户首条消息承担。
- 本场提示暂不在主 UI；数据和 Remote 保留。

## 1.0.1（2026-11-07）

稳定补丁：依据 2026-11-04 审计与 2026-11-07 复核。

- `sticky` 语义修正：`0` = 只命中本轮，`N` = 额外保持 N 轮；
- 本场提示上限统一 200（文案、工具、存储、装载）；
- `cosplay_note` 不再回退 `agent.id`，缺少 `agent.session.id` 时明确报错；
- 英文触发词大小写不敏感；
- `lore` / `scenes` 跨数组 id 去重；
- 只有 `play.note` 的卡不再丢 note；
- 索引尾部预算、`buildIndex` 累计长度；
- profile patch 兜底写入：`.bak` + 整块回读校验 + 失败恢复。

## 1.0.0（2026-11-05）

首个正式版。包名 `dsh-cosplay-v3-optimization` → **`dsh-cosplay-script`**。

### 角色卡

- v5 结构：固定槽位（identity / consciousness / personality / voice / userProfile / rules / behavior）+ 按需条目（lore / scenes）。
- 槽位标题、顺序、建议字数、隐藏/删除可在设置页配置；标题进入模型看到的 Markdown 标题。
- 旧 `fields[]` / v4 `core` 自动迁移；落盘不再重复保存 `fields` 与 `core`，状态文件约减半。
- 本场提示（每会话 ≤200 字）、角色级深度提示（play.note）。
- 内置默认卡：蓝色大肥鱼、洁尔佩塔（3 条设定 + 2 个场景）。

### 注入

- 核心槽位走 `systemPrompt.section`（order 5），每轮按 session 重算。
- 角色提示 → 本场提示 → 命中条目走 `systemPrompt.context`（order 300），位于上下文末尾。
- 条目支持触发词、排除词、优先级、预算、sticky/cooldown、常驻。
- `cosplay_note` 工具：模型在场景变化时更新本场提示。

### 设置页

- 总开关 / 思考风格 / 会话绑定 / 失效绑定提示。
- 角色库、三页编辑器（核心 / 扮演 / 条目）、槽位设置、注入预览。
- 会话标题栏与新会话页的角色选择器。

### 工程

- 零运行时依赖（三个 lite 层替代内核包）。
- JSON 持久化到 `$DSH_HOME/cosplay/<profile>.json`，写入前快照 20 份。
- 13 个 Remote 端点、8 个工具；host/client 描述符由测试逐字比对。
- 40 条 store 单测 + host 集成 + client 渲染冒烟。

## 0.12.0

- 本场提示（Author's Note）与角色级深度提示。
- 槽位设置：改标题/顺序/建议字数/隐藏/删除/添加。

## 0.11.0

- 槽位 schema 可配置；设置页注入预览。
- 修复设置页空白（factory 提前 return 导致的 TDZ）。

## 0.10.0

- v5 固定槽位 + 按需条目的第一版；从 v3/v4 迁移。
