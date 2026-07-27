## Context

全新项目，仓库为空。目标是一个本地开发用的调试小工具：把浏览器里复制出来的 SignalR MessagePack 二进制消息（已转成 base64）还原并解析成可读消息体。

关键约束：
- `@microsoft/signalr-protocol-msgpack` 是为浏览器/Node 客户端设计的，其协议实现类 `MessagePackHubProtocol` 需要 `TransferFormat.Binary` 的数据。它的 `parseMessages(input, logger)` 接口接收 `ArrayBuffer`/`Uint8Array` 并返回消息数组，可直接复用，无需真正建立 SignalR 连接。
- 该库对 SignalR 帧使用了长度前缀（VarInt）编码。直接从浏览器抓到的单条消息二进制通常已带前缀，`parseMessages` 会自行处理。

## Goals / Non-Goals

**Goals:**
- 后端提供一个 HTTP 接口：base64 → Buffer → `MessagePackHubProtocol.parseMessages` → JSON。
- 前端单输入框页面，粘贴即解析，格式化展示结果与错误。
- 结构清晰、依赖最小、本地一条命令即可跑起来。

**Non-Goals:**
- 不做真实的 SignalR 连接 / 握手 / 实时通道。
- 不做用户系统、持久化、鉴权。
- 不做 JSON 协议（text）解析，本期只针对 MessagePack 二进制。

## Decisions

**1. 后端框架：Express（Node + TypeScript）**
- 理由：解析工具接口极简，Express 上手快、生态成熟。备选 Fastify/原生 http；Express 足够且更直观，符合"简单易懂"。

**2. 复用 `MessagePackHubProtocol.parseMessages` 而非手写 msgpack 解码**
- 理由：该类已正确处理 SignalR 的长度前缀 + MessagePack 帧格式，直接喂二进制即可拿到 `{ type, target, arguments, ... }` 结构。手写 `@msgpack/msgpack` 解码会漏掉 SignalR 帧协议层。
- 备选：直接用 `@msgpack/msgpack` decode —— 放弃，因为拿不到 SignalR 语义（消息类型、Invocation/StreamItem 等）。

**3. 接口契约**
- `POST /api/parse`，请求体 `{ "data": "<base64>" }`。
- 成功：`{ "ok": true, "messages": [...] }`，`messages` 为解析出的消息数组。
- 失败：`{ "ok": false, "error": "<原因>" }`，HTTP 400/422 区分校验错误与解析错误。
- 统一返回结构，前端只看 `ok` 分支。

**4. parseMessages 的 logger 依赖**
- 该方法签名需要一个 `ILogger`。传入一个 no-op logger（`{ log() {} }`）即可，无需接入日志系统。

**5. 前端：Vite + React（TypeScript）**
- 理由：Vite 启动快、配置少，契合"界面简洁"。单组件即可：textarea + 解析按钮 + 结果区（格式化 JSON）。
- 开发期用 Vite proxy 把 `/api` 转发到后端端口，避免 CORS 配置。

**6. 工程结构**
- 单仓库两目录：`server/`（后端）与 `web/`（前端），各自独立 `package.json`，根目录可选 npm workspaces 或简单脚本并行启动。本期用两个独立包 + 根 README 说明启动方式，保持简单。

## Risks / Trade-offs

- [浏览器复制出的二进制格式可能不含 SignalR 长度前缀] → `parseMessages` 可能解析失败。缓解：解析失败时回退尝试直接用 `@msgpack/msgpack` 解一次裸 payload，并在返回中标注是"裸 MessagePack"模式，给出更多线索。
- [`@microsoft/signalr-protocol-msgpack` 内部 API 依赖 `TextEncoder`/`ArrayBuffer`] → Node 现代版本（>=18）均内置，锁定 Node 18+。
- [库版本升级导致 `parseMessages` 签名变化] → 锁定依赖大版本，解析逻辑集中在单个模块便于适配。
- [没有 CORS/生产部署考虑] → 本期定位本地调试工具，开发期 proxy 足够；生产化留待后续。

## Open Questions

- 示例二进制是否带 SignalR 帧前缀，需实现后用给定样例 `N5UBgKEwtUdldExvZ2ljc0VuYWJsZVZhbHVlc5G6...` 实测确认，据此决定是否默认启用"裸 MessagePack"回退。
