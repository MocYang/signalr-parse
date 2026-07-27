---
name: smoke-test
description: 全页面运行时冒烟测试 - 起 web dev、逐页导航、点主要弹窗、抓 console 真错误，专门验证 esbuild 转译/构建改动有没有引入运行时炸点（TDZ 等）。触发词 "冒烟"、"冒烟测试"、"smoke"、"全页面测试"、"逐页点一遍"。
allowed-tools: Bash(*), Read(*), Grep(*), TodoWrite(*), AskUserQuestion(*), mcp__chrome-devtools__list_pages, mcp__chrome-devtools__new_page, mcp__chrome-devtools__navigate_page, mcp__chrome-devtools__take_snapshot, mcp__chrome-devtools__wait_for, mcp__chrome-devtools__click, mcp__chrome-devtools__fill, mcp__chrome-devtools__list_console_messages, mcp__chrome-devtools__list_network_requests, mcp__chrome-devtools__get_network_request
---

# 全页面运行时冒烟测试（/冒烟）

起 `packages/web` 的 dev，用 chrome-devtools MCP 把所有页面和主要弹窗点一遍，抓 console 里的"真错误"，判断本次改动（尤其 esbuild 转译/构建配置）有没有引入运行时炸点。

**核心目标**：esbuild 转译最可能引入 **TDZ 循环引用**（`Cannot access X before initialization`），这种错构建阶段不报、只在运行时炸。逐页跑就是为了抓它。

---

## 关键事实（踩过的坑，别再试错）

- **dev 端口**：`.env` 里 PORT=32600，但常被占用，umi 会**自动顺延到 32601**。起完 dev 必须从启动日志里确认实际端口（`App listening at: Local: http://localhost:32601`），别写死。
- **editor / system 页快照巨大**（几千行），会爆上下文。对这两页：`wait_for` 命中即可证明渲染成功，**不要**整块读快照；console 报错也别整块拉，超限时按"大文件 grep"方式处理（见下）。
- **chrome-devtools 浏览器实例独占 profile**：若报 "browser is already running"，说明有残留 MCP chrome 实例。**只精确杀用了 `chrome-devtools-mcp` profile 的进程**，绝不盲杀所有 chrome（会误关用户自己的窗口）：
  ```
  Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -like '*chrome-devtools-mcp*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  ```
- **登录**：导航到 dev 若落到 `/users/login`，按以下优先级处理：
  1. **优先自动登录**：读 `.claude/.smoke-credentials.local`（明文 `userid=` / `password=` 两行）→ `fill` 用户名框（placeholder「用户名」）→ `fill` 密码框（placeholder「密码」）→ `click`「登录」按钮 → `wait_for` 跳到 `/home`。密码填**明文**即可，登录页前端会自己 sha256 后再提交。
  2. **文件不存在/读不到时回退手动**：Skill 没法在流程里暂停等登录， **停下来让用户手动登录**（在那个 MCP chrome 窗口里），用户说"好了"再继续。
  - 凭据文件已加 `.gitignore`，绝不入库；格式见 `.claude/.smoke-credentials.example`。
- **`/users` 是空白页属预期**：该目录只有 `login.jsx`/`changepwd.jsx`，没 index，不是 bug。

---

## 页面清单（约定式路由，按 src/pages 目录）

| 顺序 | 路由                | 重点                               | 要点的弹窗/交互                  |
| ---- | ------------------- | ---------------------------------- | -------------------------------- |
| 1    | `/users/login`      | 登录入口                           | 渲染即可（用户在此手动登录）     |
| 2    | `/home`             | 首页                               | 项目信息、设备/策略列表是否加载  |
| 3    | `/editor`           | **组态画布（TDZ 最高危）**         | 「生成」弹窗、「组件」tab 物料库 |
| 4    | `/logics`           | 策略                               | 「高级设置」→ 线程管理           |
| 5    | `/reports`          | 报表                               | 5 个 tab、设备树、查询表单       |
| 6    | `/tags`             | 点表                               | 列表 + 分页加载                  |
| 7    | `/system`           | **系统（菜单常被改）**             | SystemMenu 是否全渲染            |
| 8    | `/system/translate` | **多语言（TranslateList 常被改）** | 「编辑」弹窗（四语言输入框）     |

> 跑前先 `git diff --stat` 看本次改了哪些页面文件，被改到的页面要额外多点几个交互。

---

## 执行步骤

### 0. 建 TodoWrite 跟踪（页面多，必须追踪进度）

### 1. 起 dev（后台）

```
cd packages/web && pnpm dev   # run_in_background: true
```

等编译完成（日志出现 `App listening at` + `Compiled in`），**从日志读出实际端口**。

### 2. 打开浏览器

- 先 `list_pages`；若报 "browser already running"，按上面的精确杀进程命令清残留，再开。
- `new_page` 导航到 `http://localhost:<实际端口>`。
- 若落到 `/users/login` → **优先读 `.claude/.smoke-credentials.local` 自动填表登录** （fill 用户名 → fill 密码 → click「登录」→ wait_for 跳 `/home`）；文件不存在则回退**停下让用户手动登录**，等用户确认。

### 3. 逐页跑（对清单里每个页面）

1. `navigate_page` 到该路由（导航会清空上一页 console，是干净起点）。
2. `wait_for` 该页关键中文文本（命中即证明渲染成功）。
3. 渲染正常后，`click` 点开该页"要点的弹窗/交互"，确认弹窗能弹出、内容渲染。
4. 点完关掉弹窗（点「取消」，**绝不点「确定/生成/保存」**——避免误改数据/覆盖页面）。
5. `list_console_messages` types=["error"]，看本页 console 报错（抓 TDZ/前端炸点）。
6. `list_network_requests` resourceTypes=["xhr","fetch"]，看本页接口报错（抓 4xx/5xx）。
   - 列表可能很大，超限时存文件再 grep（见第 5 节）。

### 4. 判断"真错误" vs "噪音"

**真错误（要报警、可能是 esbuild/TDZ 引入的）**——grep 这些关键词：

```
before initialization | Cannot access | is not defined | is not a function
undefined is not | ReferenceError | TypeError | Invariant | Node does not exist
Unhandled | Uncaught | Failed to fetch | NetworkError
```

> 后四个抓**未捕获 Promise rejection / fetch 失败**（接口挂了但前端只 `message.error` 弹提示、不进 console 的那种抓不到，需靠第 4.5 节的网络层检查兜底）。

**已知噪音（与本次改动无关，改之前就有，忽略）**——以下 antd/React 警告不用管：

- `[antd: X] 'Y' is deprecated`（bordered / dropdownRender / destroyOnClose / footerStyle / popupClassName / overlayInnerStyle / addonAfter / onFilterDropdownOpenChange 等）
- `React does not recognize the 'X' prop`
- `findDOMNode is deprecated`
- `useForm is not connected to any Form element`
- `Same 'key' exist in the Tree`
- `Cannot update a component`

### 4.5 判断接口报错（网络层）

`list_network_requests` 拉到的请求里，挑 **status ≥ 400** 的接口 = 真报错（4xx 客户端 / 5xx 服务端）。

- **正常忽略**：status 200/204/301/302/304；`OPTIONS` 预检（preflight）；`status 0` 或 `(pending)` （多为已取消/进行中，不算错，但若某接口长期 pending 导致页面转圈，单独记一笔"慢接口"）。
- **要报警**：任何 **4xx / 5xx**。记下 `method url status`，必要时用 `get_network_request reqid=<id>` 看响应体定位（响应体可能大，加 `responseFilePath` 存文件再 grep）。
- **注意**：接口挂了但前端只弹 `message.error`（不进 console）的情况，**只有这一步能抓到** —— 别只看 console。
- 本项目接口走代理 `/_api`、`/_core`（见 dev 日志的 HPM Proxy），重点盯这些前缀的请求。

### 5. 输出超限时（editor/system 的 console 与 network 都可能很大）

被存成大文件时，**不要整块读**，直接 grep：

**console 真错误**：

```
grep -iE "before initialization|Cannot access|is not defined|is not a function|ReferenceError|TypeError|Invariant|Node does not exist|Unhandled|Uncaught|Failed to fetch|NetworkError" <大文件路径>
```

**network 报错接口**（status 4xx/5xx，按实际字段名调整）：

```
grep -iE "\"status\":\s*[45][0-9][0-9]|status=[45][0-9][0-9]" <大文件路径>
```

- 0 命中 = 该页通过（剩下都是噪音）。
- 有命中 = 定位到具体页面/组件，按 TDZ 修法用 `ref` 切环（见记忆 esbuild-transpile-tdz）。

### 6. 汇总

出一张表：每页 渲染✅/❌ + 点的弹窗 + **console 真错误数** + **接口报错数(4xx/5xx)**。结论两句：① 有没有 esbuild/TDZ 引入的前端运行时炸点；② 有没有挂掉的接口。

---

## 收尾

dev 是后台跑的，测完按需保留（用户可能还要继续看）。不主动杀 dev，除非用户要求。
