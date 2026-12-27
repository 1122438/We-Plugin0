# dsh-cosplay-script · 会话剧本

> 给 **指定会话** 绑定角色卡。卡作为**隐藏 runtime context** 注入：用户界面不可见，模型可见。
> 不把条目正文推进聊天，也不向模型暴露任何 `cosplay_*` 工具。

![设置 → 会话剧本](https://raw.githubusercontent.com/1122438/We-Plugin0/main/dsh-cosplay-script/docs/screenshots/settings.png)

## 角色卡格式

### 小卡（通用骨架）

适合办公、半工作、轻量陪伴；默认五块：

```text
身份简介
意识
核心特质（可选；没有就并入意识）
说话风格（可选；没有就并入意识）
对管理员（用户）的认知
```

每张卡另有**独立的扮演提示词**，接在卡尾；会话场景由用户第一条消息承担，不做字段。

### 大卡（自由正文）

```text
角色名
角色卡正文（不限字数，Markdown / 纯文本）
扮演提示词（独立）
```

- 不做模板、大纲、固定字段；
- 身份、人设、关系、经历、场景、私密场景都写在正文里，顺序就是注入顺序；
- 扮演提示词每张卡独立，不塞进角色设定。

## 功能

- **会话级**：逐会话绑定角色与开关，其它会话保持默认助手；
- **隐藏注入**：`cosplay:card` runtime context，不显示在聊天里；
- **小卡表单**：身份 / 意识 / 特质 / 语气 / 用户认知；
- **大卡编辑器**：一个不限字数正文框；
- **扮演提示词**：每卡独立，接在卡尾；
- **会话绑定**：标题栏 / 新会话页 / 设置页均可选择角色；UI 不提供解绑；
- **角色库分区**：小卡 / 大卡切换；默认角色与「我的角色」分组显示；角色列表独立滚动。
- **状态文件 v2**：`schemaVersion: 2`，会话映射为 `sessions`，旧 `sessionStates` 自动迁移。
- **角色卡注入预览**：设置页可展开，只读显示当前角色卡最终注入内容，不用翻思维链。
- **本场提示**：暂时下线（UI 与注入关闭，`sessionNotes` 数据保留），不再影响卡 context。
- **零运行时依赖**：不 import 内核包。

## 安装

把插件目录放进 `$DSH_HOME/plugin-src/`，在 `profiles/<profile>/package.json` 里以 `link:` 加入；或通过插件市场安装。

深度对话预设 **`角色扮演_深度`（`roleplay-deep`）随插件内置**：安装后自动出现在 Agent 预设列表，不需要再单独安装 preset bundle。

预设由插件的 `cordis.patch.yml` 插入：一句静态 persona + `includeRuntimeContext: true`，无工具。角色卡仍由 `cosplay:card` 隐藏 context 提供。

## 数据

状态在：

```text
$DSH_HOME/cosplay/<profile>.json
```

每次写入前快照到 `history/`；旧 v3–v5 字段（slots / fields / lore / scenes / play）在读取时迁移进新卡：

- 小卡字段来自旧 slots / fields；
- 大卡正文保留旧设定、场景、扮演字段的完整内容；
- 旧 `system_prompt` 迁移为扮演提示词。

## 开发

```bash
npm run verify
```

覆盖：新模型归一化、旧卡迁移、小/大卡渲染、会话绑定、隐藏 context、并发写入、客户端描述符对齐。

## 兼容性

面向 DSH 0.4.0-rc.1，同时兼容 0.3.0-rc.1（`engines.dsh: >=0.3.0-rc.1 <0.5.0-0`）：

- 会话列表走原生 `sessionController.list`：0.4 起为 `list(signal)`，0.3 为 `list(request, signal)`，按声明参数个数兼容两代；
- 标题读 `sessionProjections` 的投影缓存，卡片注入读 `AssembleContext.session.id`；
- 客户端在 `ctx.remote.$mount(...)` 后用 `ctx.get` 直接取命名空间服务（0.4 为 `remote:cosplay`，0.3 为 `remote.cosplay`），不再注入 0.4 已弃用的 `remote.cosplay` 关联键。

不声明 `tools` 服务依赖——本插件不注册任何模型工具，卡片只作为 `cosplay:card` runtime context 注入。
对 0.2.x 保留兜底（`sessionQuery` + `sessionProjectionCache` + `scope.id`），但主路径是原生的。

## 已知限制

- 卡在 runtime context 中，长对话可能被压缩；
- 预设必须 `includeRuntimeContext: true`，否则卡会被内核丢弃；
- 本场提示暂时下线；角色卡继续走 `cosplay:card` 隐藏 context；
- 客户端设置页需要重启 DSH 才能加载主机端新代码。

## 性能基线

```bash
npm run bench
```

50 张卡本地基线：render 约 0.0022ms/卡；状态 normalize 约 0.2ms/次（视机器而定）。
