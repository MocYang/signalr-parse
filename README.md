# SignalR 消息解析工具

## Chrome 扩展

如果要监听**业务页面已有的 WebSocket 连接**，使用 Chrome 扩展，无需启动下面的前后端服务。

- [构建与打包](extension/README.md#构建与打包)：从源码生成扩展目录和 ZIP 安装包
- [首次安装](extension/README.md#首次安装)：安装 ZIP 包或本地构建产物
- [更新已安装的扩展](extension/README.md#更新已安装的扩展)：覆盖原目录 → 重新加载扩展 → 刷新业务页面
- [常见问题](extension/README.md#安装与更新常见问题)

## 双端版

把 SignalR MessagePack **二进制消息**还原并解析成可读的消息体，方便开发调试。两种用法：

- **实时监听**：粘贴一个 hub 的完整 ws/wss 地址（含 access_token），工具自建连接、实时解析展示服务器推送的消息；可同时监听多个连接。
- **手动解析**：把浏览器里复制出来的单条 base64 消息粘进去，解析出消息体。

> 实时监听说明：WebSocket 是点对点的，工具是**另建一条连接**到同一 hub，能收到服务器**推送/广播**类消息，收不到只发给其它连接的定向响应。access_token 会过期，页面刷新后重新贴地址即可。

## 结构

- `server/` —— Node + Express 后端，用 `@microsoft/signalr-protocol-msgpack` 解析
- `web/` —— React + Vite 前端，两个 Tab：实时监听 / 手动解析
- `extension/` —— Chrome 扩展，直接监听当前页面已有的连接，安装与更新见上方文档

## 启动

需要 Node 18+（推荐 22）。开两个终端：

```bash
# 终端 1：后端（默认 53000 端口，可用 PORT 覆盖）
cd server
npm install
npm run dev

# 终端 2：前端（默认 51730 端口，/api 已代理到后端）
cd web
npm install
npm run dev
```

打开 http://localhost:51730 ，粘贴 base64 消息，点「解析」。

## 部署（Windows 开机自启）

生产模式下前端会被打包进后端，**只有一个进程、一个端口**，浏览器直接访问后端地址即可。

### 1. 构建

在项目根目录：

```bash
pnpm run build
```

依次做三件事：构建前端 → 把产物拷到 `server/public` → 编译后端到 `server/dist`。

构建完可以先手动跑一下确认没问题：

```bash
pnpm run start        # 访问 http://localhost:53000
```

### 2. 注册成 Windows 服务

用**管理员权限**打开 PowerShell，在项目根目录执行：

```bash
pnpm run service:install
```

装完即启动，之后**开机自动运行**，无需登录桌面；进程崩溃会自动拉起。

在「服务」管理器里可以看到名为 **SignalR Parser** 的服务，也可手动启停：

```powershell
Start-Service "SignalR Parser"
Stop-Service  "SignalR Parser"
```

### 3. 改端口

服务的端口在安装时写入配置，改端口需重装：

```bash
pnpm run service:uninstall
$env:PORT = "8080"
pnpm run service:install
```

### 4. 日志与卸载

- 运行日志：项目根目录下的 `daemon/` 文件夹（`*.out.log` / `*.err.log`）
- 卸载服务（管理员权限）：`pnpm run service:uninstall`

> 代码更新后需要重新 `pnpm run build`，然后重启服务生效。

## 接口

`POST /api/parse`

请求体：

```json
{ "data": "<base64 字符串>" }
```

成功：

```json
{ "ok": true, "mode": "signalr", "messages": [ ... ] }
```

- `mode`: `signalr`（走 SignalR 帧协议）或 `raw-msgpack`（回退：整段当裸 MessagePack 解）

失败：

```json
{ "ok": false, "code": "INVALID_BASE64", "error": "..." }
```

错误码：`EMPTY_INPUT` / `INVALID_BASE64`（HTTP 400）、`PARSE_FAILED`（HTTP 422）。

## 示例

base64：

```
N5UBgKEwtUdldExvZ2ljc0VuYWJsZVZhbHVlc5G6MDFLV1pTMTBEUDlCUjIxMDE2WEhaUjBGUEI=
```

解析结果：

```json
{
  "type": 1,
  "target": "GetLogicsEnableValues",
  "arguments": ["01KWZS10DP9BR21016XHZR0FPB"],
  "invocationId": "0",
  "headers": {},
  "streamIds": []
}
```

`type: 1` 表示 Invocation（方法调用）消息。
