## 1. 工程初始化

- [x] 1.1 建立仓库结构：`server/` 与 `web/` 两个目录，根目录加 README 说明启动方式
- [x] 1.2 初始化 `server/` 的 `package.json`（Node + TypeScript + Express）
- [x] 1.3 安装后端依赖：`@microsoft/signalr-protocol-msgpack`、`@microsoft/signalr`、`express`，以及 dev 依赖 `typescript`、`tsx`、`@types/express`、`@types/node`
- [x] 1.4 初始化 `web/`：用 Vite 创建 React + TypeScript 模板

## 2. 后端：解析核心

- [x] 2.1 编写解析模块 `server/src/parser.ts`：base64 → Buffer 的还原函数，含非法 base64 校验
- [x] 2.2 在 parser.ts 中用 `MessagePackHubProtocol.parseMessages(buffer, noopLogger)` 解析二进制，返回消息数组
- [x] 2.3 实现解析失败回退：尝试用 `@msgpack/msgpack` 直接 decode 裸 payload，并在结果中标注模式
- [x] 2.4 统一错误处理：区分"空输入"、"非法 base64"、"解析失败"三类错误

## 3. 后端：HTTP 接口

- [x] 3.1 搭建 Express 应用，暴露 `POST /api/parse`，请求体 `{ data: string }`
- [x] 3.2 接口返回统一结构：成功 `{ ok: true, messages }`，失败 `{ ok: false, error }`，并设置对应 HTTP 状态码
- [x] 3.3 加启动脚本（`npm run dev`），监听可配置端口

## 4. 前端：界面与联调

- [x] 4.1 编写单组件页面：一个 textarea 输入框 + "解析"按钮 + 结果展示区
- [x] 4.2 提交时校验非空，调用后端 `/api/parse`
- [x] 4.3 成功时格式化展示消息类型与消息体（美化 JSON）；失败时展示错误提示
- [x] 4.4 配置 Vite dev proxy，将 `/api` 转发到后端端口
- [x] 4.5 用短横杠命名的 class 写简洁样式，保证界面清爽可读

## 5. 验证

- [x] 5.1 用给定样例 base64 实测：确认能否正常解析，据此决定是否默认启用裸 MessagePack 回退
- [x] 5.2 覆盖异常路径：空输入、非法 base64、无法解析的二进制，确认返回清晰错误
- [x] 5.3 更新根 README：记录启动步骤与样例
