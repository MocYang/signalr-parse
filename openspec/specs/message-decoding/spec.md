# message-decoding Specification

## Purpose
TBD - created by archiving change add-signalr-parser. Update Purpose after archive.
## Requirements
### Requirement: Base64 还原为二进制
后端 SHALL 接收 base64 编码的字符串输入，并将其还原为原始二进制字节序列，作为后续 MessagePack 解析的输入。

#### Scenario: 合法 base64 还原成功
- **WHEN** 后端收到一个合法的 base64 字符串
- **THEN** 后端将其解码为二进制 Buffer，并进入解析流程

#### Scenario: 非法 base64 输入
- **WHEN** 后端收到的字符串不是合法 base64（含非法字符或长度错误）
- **THEN** 后端 MUST 返回明确的错误信息，指出输入不是有效的 base64，且不抛出未捕获异常

### Requirement: MessagePack 消息解析
后端 SHALL 使用 `@microsoft/signalr-protocol-msgpack` 协议将二进制字节解析为 SignalR 消息对象，并将结果转为可序列化的结构返回。

#### Scenario: 成功解析 SignalR 消息
- **WHEN** 输入二进制是一条合法的 SignalR MessagePack 消息
- **THEN** 后端 MUST 解析出消息类型与消息体，并以 JSON 结构返回给调用方

#### Scenario: 解析出多条消息
- **WHEN** 输入二进制包含多条 SignalR 帧
- **THEN** 后端 MUST 返回一个包含全部已解析消息的数组

#### Scenario: 二进制无法被解析
- **WHEN** 二进制内容不是合法的 SignalR MessagePack 消息
- **THEN** 后端 MUST 返回明确的解析失败错误信息，而不是崩溃

### Requirement: HTTP 解析接口
后端 SHALL 暴露一个 HTTP 接口，接收待解析内容并返回解析结果或错误。

#### Scenario: 通过接口提交并获得结果
- **WHEN** 前端向解析接口 POST 一个包含 base64 字段的请求体
- **THEN** 后端 MUST 返回统一格式的 JSON：成功时携带解析后的消息，失败时携带错误描述

#### Scenario: 空输入
- **WHEN** 请求体中的待解析内容为空
- **THEN** 后端 MUST 返回校验错误，提示输入不能为空

