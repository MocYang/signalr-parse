# extension-ui Specification

## Purpose
TBD - created by archiving change add-chrome-extension. Update Purpose after archive.
## Requirements
### Requirement: 页面内悬浮面板

扩展 SHALL 以悬浮层的形式把界面呈现在业务页面之上，MUST NOT 改变页面自身的布局，MUST NOT 阻挡对页面的操作。面板样式 MUST 与页面互相隔离。

#### Scenario: 面板不挤压页面

- **WHEN** 面板显示时
- **THEN** 页面的文档宽度与元素布局 MUST 与未显示面板时完全一致

#### Scenario: 不挡页面点击

- **WHEN** 用户点击面板之外的页面区域
- **THEN** 点击 MUST 正常作用于页面，不被扩展拦截

#### Scenario: 样式互不污染

- **WHEN** 业务页面定义了自己的全局样式
- **THEN** 面板的外观 MUST NOT 被其影响；面板自身的样式也 MUST NOT 泄漏到页面上

### Requirement: 按标签页开关

扩展 SHALL 通过点击扩展图标显示或隐藏当前标签页的面板。面板 MUST 只属于打开它的那个标签页。

#### Scenario: 首次打开

- **WHEN** 用户在某个页面点击扩展图标
- **THEN** 该页面 MUST 浮出面板，并展示已采集到的连接与消息

#### Scenario: 再次点击关闭

- **WHEN** 面板已显示时用户再次点击图标
- **THEN** 面板 MUST 隐藏；重复点击 MUST NOT 产生第二个面板

#### Scenario: 切换标签页

- **WHEN** 用户切换到另一个标签页
- **THEN** 该标签页 MUST NOT 出现面板，除非用户在该页也点了图标；两个标签页的数据 MUST 互不混淆

#### Scenario: 面板隐藏期间仍在采集

- **WHEN** 面板被关闭一段时间后重新打开
- **THEN** 期间采集到的消息 MUST 仍在缓冲上限内可见

#### Scenario: 受限页面

- **WHEN** 用户在 `chrome://` 等无法注入的页面点击图标
- **THEN** 扩展 MUST 静默失败，MUST NOT 抛出可见错误

### Requirement: 面板可拖动、缩放与折叠

面板 SHALL 支持调整自身的位置与尺寸，并可折叠为仅标题栏。这些状态 MUST 被记住。

#### Scenario: 拖动移动位置

- **WHEN** 用户按住标题栏拖动
- **THEN** 面板 MUST 跟随指针移动；拖动过程 MUST 保持流畅，不因消息量大而卡顿

#### Scenario: 拖动缩放尺寸

- **WHEN** 用户拖动面板右下角的缩放把手
- **THEN** 面板 MUST 随之改变宽高，并 MUST NOT 小于可用的最小尺寸

#### Scenario: 不会被拖出屏幕

- **WHEN** 用户把面板拖向视口之外，或窗口被缩小
- **THEN** 面板 MUST 被拉回可见范围，至少保留标题栏可见可再次拖动

#### Scenario: 折叠与展开

- **WHEN** 用户点击折叠按钮
- **THEN** 面板 MUST 收起为仅剩标题栏；再次点击 MUST 恢复原有尺寸与内容

#### Scenario: 记住布局

- **WHEN** 用户调整过位置、尺寸或折叠状态后重新打开面板
- **THEN** 面板 MUST 按上次的状态呈现

### Requirement: 连接列表

界面 SHALL 以列表形式展示当前页面的全部 WebSocket 连接，每项包含可辨识的地址、连接状态与已采集消息数。

#### Scenario: 展示连接项

- **WHEN** 当前页面存在一条或多条被采集的连接
- **THEN** 每条 MUST 展示状态指示（已连接 / 已断开 / 出错）、简写地址（完整地址可通过悬浮查看）与消息条数

#### Scenario: 尚无连接

- **WHEN** 当前页面还没有任何 WebSocket 连接被采集到
- **THEN** 界面 MUST 展示空态提示，说明需要页面自身发起连接才会出现记录

#### Scenario: 选中连接

- **WHEN** 用户点击某条连接
- **THEN** 消息流 MUST 切换为该连接的消息；未主动选择时 MUST 默认选中第一条

### Requirement: 实时消息流

界面 SHALL 实时展示所选连接的消息，最新消息在最上方，每条可展开查看完整解析结果。

#### Scenario: 新消息实时到达

- **WHEN** 页面连接上收到或发出新消息
- **THEN** 该消息 MUST 在无需手动刷新的情况下出现在消息流顶部

#### Scenario: 消息行摘要

- **WHEN** 展示一条消息
- **THEN** 折叠状态下 MUST 展示时间、方向标识（发送 / 接收）与类型摘要

#### Scenario: 请求与响应可配对

- **WHEN** 消息带有 `invocationId`
- **THEN** 摘要 MUST 展示该 id，使调用与其响应能够一眼对应

#### Scenario: 错误消息醒目

- **WHEN** 某条消息自带 `error`（如失败的 Completion）
- **THEN** 该行 MUST 以错误色标出，且摘要 MUST 直接展示错误的关键内容，而不是只显示消息类型

#### Scenario: 展开查看详情

- **WHEN** 用户点击某条消息
- **THEN** 界面 MUST 展示格式化后的完整 JSON 内容

#### Scenario: 解析失败的消息

- **WHEN** 某帧无法被解析
- **THEN** 该行 MUST 明确标记为「无法解析」并可展开查看其字节长度与十六进制预览，MUST NOT 直接丢弃或让界面报错

### Requirement: 噪声过滤

界面 SHALL 提供过滤能力，让用户在高频消息中快速定位目标。

#### Scenario: 隐藏心跳

- **WHEN** 用户开启「隐藏心跳」
- **THEN** Ping 类型的消息 MUST 从消息流中隐藏；关闭该开关后 MUST 重新出现

#### Scenario: 关键字过滤

- **WHEN** 用户输入关键字
- **THEN** 消息流 MUST 只保留其类型名、方法名或消息内容命中该关键字的条目

#### Scenario: 清空消息

- **WHEN** 用户对某条连接点击「清空」
- **THEN** 该连接已展示的消息 MUST 被清除，此后新到达的消息 MUST 继续正常展示

