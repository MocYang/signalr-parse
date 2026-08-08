## 1. 工程骨架与构建

- [x] 1.1 新建 `extension/` 目录及独立 `package.json`（依赖：`react`、`react-dom`、`@microsoft/signalr-protocol-msgpack`、`@msgpack/msgpack`、`vite`、`typescript`、`@types/chrome`）
- [x] 1.2 建立源码结构：`src/injected.ts`（MAIN world）、`src/content.ts`（ISOLATED）、`src/background.ts`、`src/panel/`（React 侧边栏）、`src/decode/`（解码层）、`src/shared/`（跨脚本共用的消息协议类型与常量）
- [x] 1.3 编写 `public/manifest.json`：MV3、`sidePanel` + `storage` 权限、两条 content_scripts（`world: "MAIN"` 与默认 ISOLATED，均 `document_start` / `<all_urls>` / `all_frames: false`）、`side_panel.default_path`、`background.service_worker`
- [x] 1.4 编写 `scripts/build-scripts.mjs`：用 esbuild 把 `injected.ts` / `content.ts` / `background.ts` 各自打成自包含 IIFE 单文件（rollup 多入口不支持 iife 输出，故未采用原计划的第二份 Vite 配置，见 design 决策 7）
- [x] 1.5 编写 `vite.config.ts` 构建侧边栏页面（`base: './'`），manifest 与图标经 `public/` 由 Vite 拷贝到 `dist/`
- [x] 1.6 配置 `npm run build` 串联 图标生成 → 类型检查 → 侧边栏 → 三个脚本，验证 `dist/` 结构完整
- [x] 1.7 用 `scripts/gen-icons.mjs` 程序化生成 16/48/128 三种尺寸图标（内置最小 PNG 编码器，仓库不存二进制素材）

## 2. 解码层（纯浏览器移植）

- [x] 2.1 移植 `server/src/parser.ts` 为 `src/decode/parser.ts`：`Buffer` 全部换成 `Uint8Array`，保留「SignalR 协议优先 → 裸 msgpack 回退 → 抛 ParseError」三段逻辑
- [x] 2.2 移植 `web/src/live/signalr.ts` 的握手拆分（`splitHandshake`，识别 `0x1e`）与消息类型中文映射（`typeName`）到 `src/decode/signalr.ts`
- [x] 2.3 实现 `src/shared/base64.ts`：base64 ↔ `Uint8Array`（分块避免 `String.fromCharCode` 爆栈）+ hex 预览
- [x] 2.4 实现统一入口 `decodeFrame(bytes, expectHandshake)`：返回「握手附注 / 解析出的消息数组 / 无法解析降级」三类结果，失败时附带字节长度与 hex 预览
- [x] 2.5 自测 13 项全通过：Invocation、粘连多条、握手成功/失败/粘连首条消息、裸 msgpack 回退、垃圾字节降级、二进制参数可读化

## 3. 页面采集（MAIN world）

- [x] 3.1 在 `injected.ts` 中用 `class PatchedWebSocket extends WebSocket` 替换 `window.WebSocket`，构造时分配连接 id 并上报 `open` 事件（含完整 url）
- [x] 3.2 采集下行帧：构造函数内 `addEventListener('message')`，把载荷归一化为字节
- [x] 3.3 采集上行帧：覆盖 `send`，先记录再 `super.send`，全部记录逻辑包 try/catch 确保异常绝不外抛
- [x] 3.4 统一载荷归一化：`ArrayBuffer` / TypedArray / 字符串同步处理，`Blob` 异步读取；全局 `Promise` 队列串行入列，序号在 record 的同步时刻分配，保证顺序绝对正确
- [x] 3.5 监听 `close` / `error` 上报连接状态与关闭码
- [x] 3.6 通过 `window.postMessage` 上报（帧转 base64、带 source 标记与递增 seq）；真实浏览器验证页面行为零变化（`instanceof` / `readyState` / `url` / 构造函数 name / `toString()` 均与原生一致）

## 4. 桥接与缓冲（ISOLATED world）

- [x] 4.1 `content.ts` 监听 `window.message`，校验 `event.source === window` 与 source 标记，过滤掉页面自身的无关消息
- [x] 4.2 维护连接表与每连接环形缓冲（上限 300 帧，超出丢最旧），记录连接 url、状态、关闭码
- [x] 4.3 实现 `chrome.runtime.onConnect`：侧边栏连上后先推全量快照，之后按 60ms 窗口合并推增量；port 断开时清理订阅
- [x] 4.4 页面刷新 / 导航后内容脚本重建、缓冲自动清空（靠脚本生命周期实现，无需额外代码）
- [x] 4.5 `background.ts` 中设置 `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`

## 5. 侧边栏界面

- [x] 5.1 实现当前标签页跟踪：启动查 `tabs.query({active:true,currentWindow:true})`，监听 `onActivated` / `onFocusChanged`；页面导航靠 port 断线自动重连
- [x] 5.2 实现 `usePanelStore`：接快照 + 增量，按全局 seq 去重（丢弃 `<= lastSeq`），100ms 节流批量入 state，提交时对改动过的连接换新数组引用
- [x] 5.3 每帧到达时调用解码层，产出「时间 / 方向 / 类型摘要 / 完整 JSON」结构；解析失败的帧标记为「无法解析」并附 hex 预览
- [x] 5.4 连接列表：状态点（已连接/已断开/出错）+ 简写地址（完整地址 title 悬浮）+ 消息数，点击切换选中，默认选中第一条
- [x] 5.5 空态：当前页面还没有连接时给出提示，说明需页面自身发起连接
- [x] 5.6 消息流：最新在上、`details` 可折叠、行内显示时间（到毫秒）与方向标识（↑ 发送 / ↓ 接收）与类型摘要，展开显示格式化 JSON
- [x] 5.7 过滤条：隐藏心跳开关（偏好存 `chrome.storage`）、关键字过滤（匹配类型名 / target / 内容）、清空按钮、「仅保留最近 300 条」提示
- [x] 5.8 样式：短横杠 class 命名，深浅色跟随系统，300px 窄宽度下零横向溢出

## 6. 联调与验收

- [x] 6.1 静态校验 `dist/`：manifest 为合法 MV3、10 个引用文件全部存在、两条 content_scripts 的 world 与时机正确（**真机装载确认待用户执行**，见下方说明）
- [x] 6.2 用本地模拟 SignalR 服务（真实 WebSocket + 真实 msgpack 帧）端到端验证：连接自动登记、上行握手请求与下行握手响应分别识别、粘连的首条业务消息正确拆出、Ping / Invocation 实时解析、上下行都能采到、`close(3001)` 正确上报
- [x] 6.3 边界场景验证：无法解析的帧降级展示不报错、连接断开后历史消息仍可查、清空后新消息继续进来、切换连接数据不串
- [x] 6.4 零外部请求验证：侧边栏加载与运行期间网络面板只有自身资源，无任何对外请求，console 零报错
- [x] 6.5 高频压测：一次推 350 帧，解码耗时 4ms，正确截断到 300 条，界面无卡顿
- [x] 6.6 编写 `extension/README.md`：构建命令、离线加载步骤、权限用途说明、工作原理、已知边界
- [x] 6.7 确认 `web/` 与 `server/` 零改动（`git status` 只有 `extension/` 与本 change 目录）

### 真机确认（已由用户完成）

- [x] 在 `chrome://extensions` 加载 `extension/dist`，无 manifest 报错、图标正常、能打开界面
- [x] 真实 SignalR 业务页面验证：4 条连接自动出现、上下行成对、握手与业务消息实时解析无误

## 7. 改为页面内悬浮面板（用户反馈后的形态调整）

用户提出三点：面板不该跟着切页跑、不该挤压页面、要能拖能折叠。三者合起来只有一个解法——放弃 Chrome Side Panel，改为 content script 注入的悬浮层。

- [x] 7.1 构建链路改造：移除 Vite 与 `@vitejs/plugin-react`，四个入口（injected / content / background / panel）统一由 `scripts/build.mjs` 用 esbuild 打成 IIFE；CSS 走 `text` loader 内联
- [x] 7.2 `content.ts` 改为把 `{ snapshot, subscribe }` store 挂到隔离世界的 window，砍掉 port 与跨进程消息；新增 `toggle-panel` 消息响应
- [x] 7.3 `background.ts` 改为 `action.onClicked`：先问内容脚本面板在不在，在就就地切换，不在才 `executeScript` 注入面板
- [x] 7.4 新增 `src/panel.tsx` 入口：Shadow DOM 宿主（`fixed` 铺满视口 + `pointer-events: none`，面板内部恢复），`:host { all: initial }` 切断页面样式继承
- [x] 7.5 新增 `usePanelFrame`：标题栏拖动、右下角缩放、折叠展开、关闭；位置尺寸只走 ref + DOM style（不触发列表重渲染），松手才持久化；越界自动拉回视口
- [x] 7.6 `usePanelStore` 改为直接订阅 store（先吃快照再订增量），删除 `useActiveTab` 与 port 重连逻辑
- [x] 7.7 manifest 调整：移除 `side_panel` 与 `host_permissions`，权限改为 `activeTab` + `scripting` + `storage`
- [x] 7.8 验证：页面布局零变化（卡片仍 3 列、文档宽度不变）、拖动 / 缩放 / 越界拉回 / 折叠展开 / 关闭重开 / 重复注入不产生第二个面板，全部通过

## 8. 代码审查后的修复

- [x] 8.1 **帧内容不再广播给页面**：主世界与隔离世界在 `document_start` 握手换取 `MessageChannel`，数据只走私有端口；带 `hello` 重试解决两脚本启动顺序不定；端口建不起来时退回广播但在面板顶部挂橙色警告
- [x] 8.2 **通道事件全字段结构校验**：畸形/伪造事件一律丢弃不解引用；私有通道一旦收到过数据就锁死，此后广播路径的事件不认，避免页面凭一条垃圾消息挂出降级警告
- [x] 8.3 **上行帧同步编码**：非 Blob 载荷在 `record` 的同步时刻就完成 base64，消除页面复用发送缓冲导致的字节被覆写；Blob 不可变，仍走队列保序
- [x] 8.4 **解码全链路容错**：单帧解码异常降级为「帧数据损坏」行，不再中断快照循环、导致订阅建立不起来而整个面板失效
- [x] 8.5 **握手识别收紧**：要求分隔符前是 JSON 对象（先卡 `{` 再校验类型），修正 `31 1e …` 这类裸数字被误判为「握手成功」并吞掉前导字节的问题
- [x] 8.6 **面板首帧不闪跳**：`useLayoutEffect` 先按默认布局定位，再异步覆盖存档；`chrome.storage` 全部读写补 `.catch`，孤儿内容脚本下不再卡在原点
- [x] 8.7 **无采集脚本时给出提示**：新增 `NeedsReload` 面板，说明扩展刚装/刚重载需要刷新页面，并提供刷新按钮，取代原先点图标毫无反应的静默失败
- [x] 8.8 iframe 覆盖（审查第 8 条）**不在本次修复**：需要每个 frame 各自采集再汇总到顶层，属独立改造；已如实写入 README 已知边界与 design 风险表
- [x] 8.9 验证：解码修复 10 项单测通过；浏览器实测第三方脚本只能偷听到 `hello`/`port` 两条无数据握手、**零帧泄露**；伪造事件全部被拒且零报错；面板首帧位置正确、无降级误报；`NeedsReload` 正常显示
