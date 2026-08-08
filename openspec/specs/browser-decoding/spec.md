# browser-decoding Specification

## Purpose
TBD - created by archiving change add-chrome-extension. Update Purpose after archive.
## Requirements
### Requirement: 纯浏览器端解码

扩展 SHALL 完全在浏览器本地完成 SignalR MessagePack 消息的解码，MUST NOT 依赖任何后端服务或网络接口。解码实现 MUST 只使用浏览器可用的 API（`Uint8Array` / `ArrayBuffer` 等），MUST NOT 依赖 Node.js 的 `Buffer`。

#### Scenario: 无服务端环境下解析

- **WHEN** 用户在没有运行任何本地服务、且断开网络的情况下使用扩展
- **THEN** 扩展 MUST 正常解析并展示消息

### Requirement: 协议优先、裸 MessagePack 回退

扩展 SHALL 优先使用 SignalR MessagePack Hub 协议解析字节（含长度前缀的帧结构）；若解析不出任何消息，则回退为把整段字节当作裸 MessagePack 解码。

#### Scenario: 标准 SignalR 帧

- **WHEN** 字节是一条或多条合法的 SignalR MessagePack 帧
- **THEN** 扩展 MUST 解析出全部消息对象，并标注解析模式为 `signalr`

#### Scenario: 单帧含多条消息

- **WHEN** 一个 WebSocket 帧内粘连了多条 SignalR 消息
- **THEN** 扩展 MUST 拆分并列出其中每一条消息

#### Scenario: 回退到裸 MessagePack

- **WHEN** 字节不符合 SignalR 帧结构，但本身是合法的 MessagePack 数据
- **THEN** 扩展 MUST 解码出该值，并标注解析模式为 `raw-msgpack`

#### Scenario: 两种方式都失败

- **WHEN** 字节既不是合法 SignalR 帧也不是合法 MessagePack
- **THEN** 扩展 MUST NOT 抛出未捕获异常，而是把该帧标记为「无法解析」并保留其字节长度与十六进制预览，供用户自行判断

### Requirement: 握手帧识别与剥离

扩展 SHALL 识别 SignalR 的 JSON 握手帧（以记录分隔符 `0x1e` 结尾），单独展示握手结果，并把与握手粘在同一帧内的首条业务消息正常解析出来。

#### Scenario: 握手成功

- **WHEN** 连接建立后的首帧是不含 `error` 字段的握手响应
- **THEN** 扩展 MUST 将其标记为「握手成功」，不当作解析失败

#### Scenario: 握手失败

- **WHEN** 握手响应中含有 `error` 字段
- **THEN** 扩展 MUST 在该连接上展示握手失败的原因

#### Scenario: 握手与首条消息粘连

- **WHEN** 首帧中分隔符之后仍有剩余字节
- **THEN** 扩展 MUST 剥离握手部分，并按正常流程解析剩余字节

### Requirement: 消息类型语义化

扩展 SHALL 把 SignalR 消息的数字类型映射为可读名称（Invocation / StreamItem / Completion / StreamInvocation / CancelInvocation / Ping / Close），用于列表摘要。

#### Scenario: 展示可读摘要

- **WHEN** 一条消息解析成功且含 `type` 字段
- **THEN** 列表行 MUST 展示对应的可读类型名；若消息带 `target`，摘要 MUST 一并展示该方法名

#### Scenario: 未知类型

- **WHEN** 消息的 `type` 不在已知映射中
- **THEN** 扩展 MUST 降级展示为「类型 N」而不是报错

