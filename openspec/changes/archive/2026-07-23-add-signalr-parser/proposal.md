## Why

SignalR 使用 MessagePack 协议时消息是二进制的，开发调试时无法直接看懂内容。开发者往往只能从浏览器复制到一段 base64，却没有趁手的工具快速还原成可读的消息体，排查问题效率低。

## What Changes

- 新增一个独立的调试小工具：前端 React 单页，只有一个输入框，粘贴 base64 编码的 SignalR 二进制消息即可解析。
- 新增 Node 后端解析服务：接收 base64 → 还原为二进制 → 用 `@microsoft/signalr-protocol-msgpack` 解析出真实消息体 → 返回给前端展示。
- 前端以结构化 / JSON 形式展示解析结果，并对解析失败给出清晰的错误提示。

## Capabilities

### New Capabilities
- `message-decoding`: 后端能力——把 base64 字符串还原为二进制，并用 SignalR MessagePack 协议解析成结构化消息体，含错误处理与返回格式约定。
- `parser-ui`: 前端能力——单输入框界面，提交待解析内容、展示解析结果与错误状态。

### Modified Capabilities
<!-- 无，全新项目 -->

## Impact

- 新建仓库工程：Node 后端（Express/HTTP 服务）+ React 前端。
- 新增依赖：后端 `@microsoft/signalr-protocol-msgpack`（及其对等依赖 `@microsoft/signalr`、`@msgpack/msgpack`）；前端 React 工具链（Vite）。
- 无对现有系统的破坏性影响（全新项目）。
