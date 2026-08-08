# extension-capture Specification

## Purpose
TBD - created by archiving change add-chrome-extension. Update Purpose after archive.
## Requirements
### Requirement: 被动劫持页面 WebSocket

扩展 SHALL 在页面主世界（MAIN world）以 `document_start` 时机替换全局 `WebSocket` 构造函数，被动记录页面自身建立的连接及其收发帧。扩展 MUST NOT 自行建立任何新的 WebSocket 连接，MUST NOT 修改、丢弃或延迟页面原有的数据流。

#### Scenario: 页面建立 SignalR 连接

- **WHEN** 被监听页面通过 `new WebSocket(url)` 建立一条连接
- **THEN** 扩展 MUST 登记该连接（分配唯一 id、记录完整 URL 与创建时间），并开始采集其后续帧

#### Scenario: 注入早于页面脚本

- **WHEN** 页面在自身脚本最开头就立刻建立 WebSocket 连接
- **THEN** 扩展的劫持逻辑 MUST 已经生效，该连接不被漏采

#### Scenario: 页面行为不被干扰

- **WHEN** 页面代码读取 `ws.readyState`、`ws.url`、绑定 `onmessage` / `addEventListener`，或调用 `send` / `close`
- **THEN** 这些行为的返回值与副作用 MUST 与未安装扩展时完全一致；扩展的采集异常 MUST 被吞掉，不得向页面抛出

### Requirement: 双向帧采集

扩展 SHALL 同时采集服务端下行帧（message 事件）与客户端上行帧（`send` 调用），并为每一帧记录方向、时间戳与递增序号。

#### Scenario: 采集下行消息

- **WHEN** 页面的 WebSocket 收到一个二进制或文本帧
- **THEN** 扩展 MUST 记录该帧原始字节、方向为「接收」、到达时间与序号

#### Scenario: 采集上行消息

- **WHEN** 页面调用 `ws.send(data)` 发送数据
- **THEN** 扩展 MUST 记录该帧原始字节、方向为「发送」、发送时间与序号

#### Scenario: 兼容多种帧载荷类型

- **WHEN** 帧载荷是 `ArrayBuffer`、`Blob`、`TypedArray` 或字符串
- **THEN** 扩展 MUST 统一归一化为字节序列后再入库；`Blob` 的异步读取 MUST NOT 打乱帧的记录顺序

### Requirement: 连接生命周期跟踪

扩展 SHALL 跟踪每条连接的状态变化，使界面能反映连接当前是否存活。

#### Scenario: 连接关闭

- **WHEN** 连接触发 `close` 事件
- **THEN** 扩展 MUST 将该连接标记为「已关闭」并记录关闭码，已采集的消息 MUST 保留可见

#### Scenario: 连接出错

- **WHEN** 连接触发 `error` 事件
- **THEN** 扩展 MUST 将该连接标记为「出错」

#### Scenario: 页面刷新或跳转

- **WHEN** 被监听页面发生刷新或导航
- **THEN** 扩展 MUST 清空该标签页此前的连接与消息记录，重新开始采集

### Requirement: 采集缓冲上限

扩展 SHALL 对每条连接保留的消息数量设置上限，超出后丢弃最旧的记录，防止长时间监听耗尽内存。

#### Scenario: 消息数超过上限

- **WHEN** 单条连接采集到的消息数超过设定上限
- **THEN** 扩展 MUST 只保留最近的若干条，并在界面上明示「仅保留最近 N 条」

### Requirement: 采集数据不出本机

扩展 SHALL 只在浏览器本地传递与处理采集数据，MUST NOT 向任何远程地址发送采集到的消息内容。

#### Scenario: 全程离线

- **WHEN** 扩展处于工作状态并持续采集消息
- **THEN** 扩展自身 MUST NOT 产生任何对外网络请求；断网环境下全部功能 MUST 正常可用

### Requirement: 采集数据不暴露给页面脚本

采集到的帧内容 SHALL 通过页面脚本无法监听的私有通道传输，MUST NOT 以广播方式发给整个页面。若私有通道无法建立而退回广播，界面 MUST 明确告知用户。

#### Scenario: 页面脚本监听不到帧内容

- **WHEN** 页面内的第三方脚本监听全部 `message` 事件
- **THEN** 它 MUST NOT 收到任何帧内容；至多只能看到不含数据的通道握手消息

#### Scenario: 通道降级时明示

- **WHEN** 私有通道未能建立，采集退回广播方式
- **THEN** 采集 MUST 继续可用，且面板 MUST 展示醒目提示，说明此刻帧内容对页面脚本可见

### Requirement: 采集链路对畸形输入免疫

扩展 SHALL 对通道上收到的每一条事件做结构校验后再落库，MUST NOT 因伪造或畸形数据抛出未捕获异常。

#### Scenario: 收到畸形事件

- **WHEN** 通道上出现字段缺失、类型错误或完全无关的数据
- **THEN** 扩展 MUST 忽略该条，MUST NOT 抛错，已有采集数据 MUST 不受影响

#### Scenario: 通道已建立后的伪造

- **WHEN** 私有通道已经工作，页面尝试通过广播伪造采集事件
- **THEN** 扩展 MUST 一律忽略，MUST NOT 因此标记为降级状态

