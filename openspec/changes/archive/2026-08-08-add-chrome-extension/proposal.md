## Why

现有工具是「前端 + Node 后端」的双端形态：用户必须手动粘贴 ws 地址、由工具**自己再建一条连接**去监听，还得先把后端服务跑起来才能解析。这两点在实际排障时都很别扭——需要手抄带 access_token 的 URL，且工具连的是"另一条"连接，看不到业务页面真实收发的那些消息。

做成 Chrome 扩展后，开发者只要打开业务页面、点开侧边栏，就能看到**当前页面自己那条 SignalR 连接**上真实流动的消息，且全程离线、无需任何服务端。

## What Changes

- 新增独立目录 `extension/`，产出一个 Manifest V3 Chrome 扩展，支持 `chrome://extensions` → 「加载已解压的扩展程序」离线安装
- 在页面主世界（MAIN world）于 `document_start` 时机劫持原生 `WebSocket`，被动采集页面自身连接的建立、收发帧与关闭事件，**不额外建立任何连接**
- 把现有后端 `server/src/parser.ts` 的解析逻辑移植为**纯浏览器实现**（`Buffer` → `Uint8Array`），随扩展一起打包，解析全程在本地完成，不发出任何网络请求
- 页面内**悬浮面板** UI：点扩展图标在当前页面浮出，列出该页面的全部 WebSocket 连接（地址 / 状态 / 消息数）与所选连接的实时消息流，自动解析并按可折叠 JSON 展示
- 面板可拖动、可缩放、可折叠、可关闭，位置与尺寸记忆；悬浮于页面之上，不改变页面布局；只属于打开它的那个标签页，切页不跟随
- 消息流支持方向标识（↑发送 / ↓接收）、隐藏心跳（Ping/Pong）、关键字过滤、清空
- **不做**手动粘贴解析：扩展只承担「自动监听」这一件事，手动解析继续留在现有 `web/` 页面
- 现有 `web/` 与 `server/` 保持原样，不做任何改动

## Capabilities

### New Capabilities

- `extension-capture`: 页面 WebSocket 劫持与帧采集——注入时机、采集内容、缓冲上限、页面隔离与安全边界
- `browser-decoding`: 纯浏览器端的 SignalR MessagePack 解码——协议优先 / 裸 msgpack 回退、握手帧剥离、解析失败的降级展示
- `extension-ui`: 页面内悬浮面板——开关方式、拖动缩放折叠、连接列表、实时消息流、过滤与清空等交互
- `extension-packaging`: 扩展的构建与离线安装——manifest 配置、权限声明、构建产物与装载方式

### Modified Capabilities

无。现有 `message-decoding`（后端 HTTP 解析）与 `parser-ui`（web 手动解析页）的需求不变，扩展是并行的第二种形态。

## Impact

- **新增**：`extension/`（独立 npm 包，esbuild 多入口构建 + React 悬浮面板；不并入现有 workspace 的运行时依赖）
- **复用**：`@microsoft/signalr-protocol-msgpack`、`@msgpack/msgpack` 两个依赖，以及 `server/src/parser.ts` 与 `web/src/live/signalr.ts` 的算法逻辑（复制并浏览器化，不做跨包 import）
- **不受影响**：`server/`、`web/`、现有 openspec specs
- **权限面**：扩展需要 `<all_urls>` 的 content script 注入权限 + `activeTab`、`scripting`、`storage`，属于开发者自用工具的合理范围，需在 README 中说明清楚
- **已知边界**：仅覆盖 WebSocket 传输；SignalR 的 SSE / Long Polling 回退传输不在本次范围
