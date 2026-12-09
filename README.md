# We-Plugin

DeepSeek Harness 插件集合。当前主插件：**dsh-cosplay-script（会话剧本）**。

```text
v2.0.1 · DSH 0.2.x · MIT · zero runtime deps
```

## 会话剧本

会话级角色扮演，只影响绑定角色卡的会话：

- 小卡：身份 / 意识 / 特质可选 / 说话风格可选 / 对用户认知；
- 大卡：自由正文，不做模板；
- 每张卡独立扮演提示词；
- 角色卡走隐藏 `cosplay:card` runtime context，不进聊天；
- 角色库小卡/大卡筛选，默认角色与「我的角色」分组；
- 「角色卡注入预览」只读查看实际卡 context；
- 零运行时依赖。

### 安装

从 [Releases](https://github.com/1122438/We-Plugin0/releases/latest) 下载 `dsh-cosplay-script-2.0.1.tgz`，然后：

```bash
dsh plugin --profile desktop add ./dsh-cosplay-script-2.0.1.tgz
```

重启 DSH 后打开 设置 → 会话剧本。

## v2.0.0 架构收口

这版重点不是加功能，而是把注入和状态收成一条线：

- 状态文件 `schemaVersion=2`，会话映射改为 `sessions`，旧 `sessionStates` 自动迁移；
- 角色卡 v7，默认卡带 `builtin`；
- 唯一 `cosplay:card` 隐藏 context，删除 section / 变量 / recall / note 注入；
- 本场提示暂时下线，`sessionNotes` 数据保留；
- v5 带 `lore/scenes/play` 的卡迁为 large，避免条目丢失；
- 坏状态文件只读并显示 health；写盘失败不再静默回退；
- 角色库、编辑器、会话绑定、注入预览拆分；
- 50 卡渲染基线约 `0.0022ms/卡`（`npm run bench`）。

完整说明见 [插件 README](dsh-cosplay-script/README.md)。Release Notes 由作者单独撰写。

## 旧版本

`v1.0.0`、`v1.0.1` 的 Release 和源码保留。旧版的槽位/召回实现可以作为参考，但不再作为当前安装路径。

## 已知限制

- 角色卡在 `runtime-context` 中，DSH 环境行变化时可能重发一次整卡快照；
- 已注入旧卡的会话换卡/关闭不会删除历史里的旧卡，换卡建议新建会话；
- 本场提示暂不启用；
- 真实 DSH 升级前建议备份 `~/.dsh/cosplay/desktop.json`。

## License

MIT
