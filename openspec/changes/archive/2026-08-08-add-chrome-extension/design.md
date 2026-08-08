## Context

现有工具是「Node 后端解析 + 浏览器前端展示」的双端形态：前端 `useSockets.ts` 自己 `new WebSocket(url)` 连一条**新连接**，把收到的帧转 base64 发给后端 `/api/parse`，由 `server/src/parser.ts` 用 `@microsoft/signalr-protocol-msgpack` 解出来再回传。

两个痛点：一是必须手抄带 `access_token` 的 ws 地址；二是看到的是工具自己那条连接，不是业务页面真实那条。

关键前提是：**这套解析根本不需要后端**。`@microsoft/signalr-protocol-msgpack` 与 `@msgpack/msgpack` 本身就是浏览器可用的，后端那份 `parser.ts` 里唯一的 Node 依赖只有 `Buffer`。换成 `Uint8Array` 之后整套逻辑可以原样搬进扩展，本次改造的实质是**把解析层从服务端平移到扩展本地，并把数据源从"自建连接"换成"劫持页面连接"**。

约束：Manifest V3；离线加载安装；不改动现有 `web/` 与 `server/`。

## Goals / Non-Goals

**Goals:**

- 装上扩展、打开业务页面、点开侧边栏，就能看到当前页面真实 WebSocket 上的消息，零配置
- 解析 100% 本地，扩展自身零网络请求，断网可用
- 对被监听页面零副作用：不新建连接、不改数据流、采集异常不外抛
- 构建产物可直接「加载已解压的扩展程序」

**Non-Goals:**

- 不做手动粘贴 base64/hex 解析（继续留在现有 `web/` 页面）
- 不覆盖 SignalR 的 SSE / Long Polling 回退传输，只做 WebSocket
- 不做消息重放、篡改、断点等主动干预能力
- 不上架 Chrome 应用商店
- 不与现有 `web/` / `server/` 共享代码模块（复制算法，不做跨包 import）

## Decisions

### 决策 1：用 MAIN world content script 劫持 `WebSocket`，而不是 chrome.debugger

**选择**：manifest 中声明一个 `world: "MAIN"`、`run_at: "document_start"` 的 content script，用子类替换全局 `WebSocket`。

```
class PatchedWebSocket extends WebSocket {
  constructor(url, protocols) {
    super(url, protocols);
    // 登记连接 + addEventListener('message'|'close'|'error') 采集
  }
  send(data) { /* 记录后交还原生 */ return super.send(data); }
}
window.WebSocket = PatchedWebSocket;
```

**为什么不用 `chrome.debugger` + `Network.webSocketFrameReceived`**：那是 DevTools 协议路径，会在页面顶部常驻一条"正在调试此浏览器"的黄条，且与用户手动开 F12 互斥，体验上不可接受。

**为什么用 `extends` 而不是 `Proxy` 或 patch `prototype.send`**：`extends` 天然继承全部实例属性、静态常量与原型方法，页面读 `ws.readyState`、`ws.url`、`instanceof WebSocket` 全部照常成立，代码也最短最好读。`send` 覆盖后先记录再 `super.send`，记录逻辑整体包 try/catch，保证任何采集失败都不影响页面发送。

**为什么必须 `document_start` + MAIN world**：晚一步页面就可能已经建好连接了；ISOLATED world 里改的是隔离副本的 `window`，对页面无效。

### 决策 2：原始帧缓冲留在 content script，不放 background

**选择**：ISOLATED world 的 content script 持有每条连接的环形缓冲（每连接上限 300 帧），并把一个 `{ snapshot, subscribe }` 的 store 挂在隔离世界的 `window` 上。

**为什么不放 background service worker**：MV3 的 SW 会在空闲约 30 秒后被回收，内存状态直接丢失。要保住就得靠常驻连接保活，那是跟平台对着干。

**为什么不放 `chrome.storage`**：高频写入会拖垮性能，而且这些数据本来就该随页面消亡。

放 content script 反而白拿三个好处：数据天然按标签页隔离；页面刷新时脚本重建，缓冲自动清空（正好是 `extension-capture` 里「刷新即清空」那条要求）；面板关着的时候采集照常进行。

于是 background service worker 只剩一件事：把图标点击变成当前标签页的面板开关。

### 决策 3：面板注入到同一个隔离世界，直接读 store

**数据流**：

```
MAIN world (injected.js 1.4KB)    ISOLATED (content.js 1KB)     面板 (panel.js 201KB)
  劫持 WebSocket                    环形缓冲 + 暴露 store          Shadow DOM 悬浮层
  帧 → base64  ──postMessage──►   同一个隔离世界   ─直接调用─►   msgpack 解码 → 列表
  （零依赖，常驻）                    （零依赖，常驻）               （点图标才注入）
```

**关键点**：面板由 `chrome.scripting.executeScript` 注入，落地在**与 content script 同一个隔离世界**，所以它直接拿 `window.__signalrParserStore` 订阅即可——不需要 port、不需要跨进程消息，也就没有序列化、时序与断线重连的问题。这条链路比原先的 Side Panel 方案少了一整层。

**为什么解析不放在注入脚本里**：那会把 msgpack 相关的几十 KB 打进**每一个**被访问页面的主世界，既拖慢页面加载又污染页面全局。注入脚本与 content 脚本必须保持零依赖、KB 级规模；面板那 201KB 只在用户点图标时才注入。

**为什么帧仍用 base64 而不是直接传 `Uint8Array`**：跨 world 传输走结构化克隆，`Blob` 与视图对象的克隆行为有坑；统一在注入脚本里转成 base64，格式简单、顺序可控。代价是体积膨胀 33%，对调试工具完全可接受。

### 决策 3b：主世界→隔离世界走私有通道，不用 postMessage 广播

`window.postMessage` 是广播：页面里任何一个第三方脚本挂个 `message` 监听器，就能拿到全部 WebSocket 帧内容（含 access_token 之类）。扩展本身不该成为这种放大器。

**做法**：两个采集脚本在 `document_start` 握手换取一条 `MessageChannel`——隔离世界造 channel，主世界喊 `hello`，隔离世界把 `port2` 转交过去，此后帧只在这条端口上流动。握手全程早于页面任何脚本执行，页面截获不到端口；且主世界只认第一个送达的端口，杜绝事后顶替。

**为什么要重试 `hello`**：两条 content script 都是 `document_start`，彼此先后顺序不保证。主世界每 10ms 喊一次直到拿到端口（上限 200ms），谁先启动都能对上。

**降级兜底**：万一端口始终建不起来（环境不支持跨 world 端口转移之类），退回广播而不是让工具彻底失效——但同时把降级状态一路带到面板顶部挂橙色警告。**功能优先，但绝不静默泄露。**

**收紧伪造面**：私有通道一旦收到过数据就锁死，此后广播路径的事件一律不认；未锁死时也要先过结构校验才接受。页面终究能通过操纵自己的 WebSocket 制造任意「真」数据，所以这一层的目标不是「让显示可信」，而是「不让页面把工具搞崩、不让它凭一条垃圾消息就挂出降级警告」。

### 决策 4：`Blob` 载荷用 per-connection 串行队列保序

`ws.send(blob)` 和 `binaryType='blob'` 时收到的帧都需要异步读取，并发读会打乱顺序。做法沿用现有 `useSockets.ts` 里的思路：每条连接挂一条 `Promise` 队列，帧按到达顺序串行入列，序号在入列时分配。

### 决策 5：面板是页面内的悬浮层，不是浏览器 UI

**选择**：放弃 Chrome Side Panel，改由 content script 注入一个 Shadow DOM 悬浮面板。

Side Panel 有三个绕不过去的硬伤：它是浏览器级 UI，**会挤压页面布局**（页面被压窄，看起来像被嵌进了扩展里）；它是**窗口级**的，切标签页时会跟过去，看到的却是另一个页面的数据；它**不能拖动、不能折叠**。

悬浮层方案一次解决：宿主元素 `position: fixed; inset: 0; pointer-events: none` 铺满视口但不吃事件，面板在它内部 `absolute` 定位并恢复 `pointer-events`——既不占页面文档流（布局零影响），也不挡页面点击。面板天然属于它所在的那个页面，切页不存在跟随问题。

**为什么必须用 Shadow DOM**：面板活在业务页面里，不隔离的话页面的 CSS 会污染面板（反之亦然）。`:host { all: initial }` 切断继承，样式以字符串注入 shadow root。

**开关方式**：点图标 → background 先向 content script 发一条 `toggle-panel`；面板已存在就地切换显隐，不存在才 `executeScript` 注入那 201KB 的 bundle。所以重复点击不会反复解析大包，也不会出现两个面板。

**代价**：`activeTab` 授予的权限在页面导航后失效，所以刷新页面需要重新点图标。可以接受——刷新本来就清空了全部采集数据，自动恢复出来的也是个空面板。

**快照与增量的重叠**用**每标签页全局递增的 seq** 去重：面板记住 `lastSeq`，丢弃不大于它的帧。比按内容去重简单也可靠得多。

### 决策 5b：拖动与缩放不走 React state

位置尺寸只存在 ref 里，手势过程中直接改 DOM style，松手才写 `chrome.storage`。消息流可能有几百行 `<details>`，每移动一像素就 `setState` 一次会明显掉帧。只有折叠状态需要真正的重渲染。

`setPointerCapture` 要包 try/catch：拿不到活动指针时（例如合成事件）它会抛 `NotFoundError`，不能让这一下把整个手势初始化打断。

### 决策 6：高频消息用节流批量入 state

SignalR 高峰期每秒可能几十上百条。每帧一次 `setState` 会让 React 渲染成为瓶颈。做法：增量先进一个待处理数组，用约 100ms 的节流窗口合并成一次 state 更新；消息流用倒序展示，超出上限截断旧的。

### 决策 7：四个入口全部走 esbuild，不用 Vite 也不用 @crxjs

`scripts/build.mjs` 一个文件搞定：三个常驻脚本一组，面板一组（多带 `jsx: automatic` 与 CSS 的 `text` loader），最后把 `public/` 拷进 `dist/`。

**为什么不用 Vite**：这四个入口没有一个是「网页」。注入脚本、内容脚本、background 都不支持 ESM `import`，必须是自包含 IIFE；面板改成注入式之后同样如此。而 rollup 的多入口构建根本不支持 iife 输出（直接报 code-splitting 不兼容），要么把同一份配置跑四遍，要么换 esbuild 一次搞定。改成悬浮面板后连 HTML 入口都没有了，Vite 的价值归零，索性整个移除。

**CSS 怎么进 Shadow DOM**：esbuild 的 `loader: { '.css': 'text' }` 把样式表读成字符串，面板启动时塞进 shadow root 的 `<style>`。既不产生额外文件，也不会漏到页面上。

**为什么不用 `@crxjs/vite-plugin`**：它对 MV3 的 `world: "MAIN"` 与多 world 注入支持历来不稳，且会引入一层 HMR 魔法。本扩展只有四个入口、结构固定，直白胜过魔法。

**为什么这些脚本用 TypeScript 而不是直接扔进 `public/`**：它们是整套链路里最容易出错、又最难调试的部分（跨 world、跨进程），类型检查的价值远超那点构建配置成本。

### 决策 8：权限清单（最小集）

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 点图标时才临时获得当前标签页权限，用于注入面板 |
| `scripting` | 首次点击时把面板 bundle 注入页面 |
| `storage` | 记住面板位置尺寸、折叠状态与「隐藏心跳」偏好 |
| `content_scripts: <all_urls>` | 必须在任意站点 `document_start` 注入采集脚本才能不漏连接 |

改成悬浮面板后**去掉了 `host_permissions`**：`executeScript` 与 `tabs.sendMessage` 都发生在 `action.onClicked` 回调里，`activeTab` 已经足够。不申请 `tabs`、`debugger`、`webRequest`。全部脚本本地打包，无远程代码。

## Risks / Trade-offs

- **[`<all_urls>` 注入面过宽]** → 注入脚本零依赖、无 WebSocket 时几乎零开销；README 明确写清权限用途；仅作开发者自用工具离线安装，不上架
- **[页面自己也 patch 了 `WebSocket`]**（少数框架或其他扩展会这么干）→ 我们的 `extends` 保留原型链且只读不改，多层 patch 可共存；若页面缓存了原始构造函数引用则会漏采，属已知边界，在 README 中说明
- **[Worker 内建立的 WebSocket 采集不到]** → content script 注入的是页面主线程，Web Worker / Service Worker 内的连接不在覆盖范围；SignalR 常规用法在主线程，暂不处理，列为已知边界
- **[iframe 内的连接采集不到]** → 采集脚本是 `all_frames: false`。改成 `true` 只是第一步，还得让每个 frame 各自采集再汇总到顶层面板（跨 frame 通信 + 连接命名空间），是一项独立改造。当前如实记入 README 已知边界，等有实际需求再做
- **[私有通道依赖跨 world 的端口转移]** → 有降级广播兜底，且降级状态在面板上可见；不会因为端口转移不可用就静默失效
- **[base64 膨胀 33%]** → 有每连接 300 帧上限兜底；换来的是链路格式统一、无克隆坑，对调试工具是划算的交易
- **[面板注入业务页面，可能与页面冲突]** → Shadow DOM 双向隔离样式；宿主 `pointer-events: none` 不挡页面点击；不占文档流所以不影响布局；面板 201KB 只在点图标时注入，不常驻
- **[`activeTab` 在页面导航后失效]** → 刷新后需重新点图标。可接受：刷新本就清空了全部采集数据，自动恢复出来也是空面板
- **[MV3 service worker 休眠]** → 已通过「状态放 content script」绕开，SW 无状态可丢
- **[解析结果与后端版本出现偏差]** → 两份实现共用同一套协议库与同样的「协议优先 / 裸 msgpack 回退」策略；本次不做代码共享，接受少量重复以换取扩展的完全独立

## Open Questions

- 是否需要「暂停采集」开关？当前设计是永远采集、面板只管展示。若实际使用中发现某些高频页面开销明显，再补一个全局开关（storage 持久化 + 注入脚本读取）
- 每连接 300 帧的上限是沿用现有 web 端的值，实际用下来若不够，是调大还是做成可配置项，留待使用反馈后决定
