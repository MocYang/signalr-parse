// 从 server/src/parser.ts 移植的浏览器版：Buffer → Uint8Array，其余逻辑一致。
// 这两个库本身就是浏览器可用的，所以整套解析不需要任何后端参与。
import { MessagePackHubProtocol } from '@microsoft/signalr-protocol-msgpack';
import { decode } from '@msgpack/msgpack';

/** signalr = 走 SignalR 帧协议；raw-msgpack = 回退到裸 MessagePack */
export type ParseMode = 'signalr' | 'raw-msgpack';

export class ParseError extends Error {}

// parseMessages 需要一个 ILogger，给个空实现即可
const noopLogger = { log() {} };

// 协议实例无状态，复用一个即可，避免每帧都 new
const protocol = new MessagePackHubProtocol();

// 按实际视图切片，避免把底层 buffer 的多余字节也带上
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * 解析二进制：优先按 SignalR 帧协议，失败则回退当作裸 MessagePack。
 * 两者都不成立时抛 ParseError，由调用方降级展示。
 */
export function parseBinary(bytes: Uint8Array): { mode: ParseMode; messages: unknown[] } {
  // 1) 首选：SignalR 帧协议（长度前缀 + msgpack 帧，一段可含多条）
  try {
    const messages = protocol.parseMessages(toArrayBuffer(bytes), noopLogger);
    if (messages.length > 0) {
      return { mode: 'signalr', messages };
    }
  } catch {
    // 落到下面的回退
  }

  // 2) 回退：整段当作裸 MessagePack
  try {
    return { mode: 'raw-msgpack', messages: [decode(bytes)] };
  } catch {
    throw new ParseError('既不是合法的 SignalR 消息，也不是有效的 MessagePack 数据');
  }
}
