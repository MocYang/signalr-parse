import { MessagePackHubProtocol } from '@microsoft/signalr-protocol-msgpack';
import { decode } from '@msgpack/msgpack';

// 三类错误码，供 HTTP 层映射状态码
export type ParseErrorCode = 'EMPTY_INPUT' | 'INVALID_BASE64' | 'PARSE_FAILED';

export class ParseError extends Error {
  code: ParseErrorCode;
  constructor(code: ParseErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// parseMessages 需要一个 ILogger，这里给个空实现即可
const noopLogger = { log() {} };

// 解析模式：signalr = 走 SignalR 帧协议；raw-msgpack = 回退到裸 MessagePack
export type ParseMode = 'signalr' | 'raw-msgpack';

export interface ParseResult {
  mode: ParseMode;
  messages: unknown[];
}

// 标准 base64 字符集校验（允许结尾 = 填充，忽略首尾空白）
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * base64 还原为二进制 Buffer，非法输入抛 ParseError。
 */
export function base64ToBuffer(input: string): Buffer {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ParseError('EMPTY_INPUT', '输入不能为空');
  }
  // 长度必须是 4 的倍数，且字符集合法
  if (trimmed.length % 4 !== 0 || !BASE64_RE.test(trimmed)) {
    throw new ParseError('INVALID_BASE64', '输入不是有效的 base64 字符串');
  }
  return Buffer.from(trimmed, 'base64');
}

// Buffer 转成协议需要的 ArrayBuffer（按实际视图切片，避免带上多余字节）
// slice 的类型是 ArrayBufferLike，但 Node 的 Buffer 底层不会是 SharedArrayBuffer，故断言收窄
function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

/**
 * 解析二进制：优先用 SignalR MessagePack 协议，失败则回退裸 MessagePack。
 */
export function parseBinary(buf: Buffer): ParseResult {
  // 1) 首选：SignalR 帧协议（含长度前缀 + msgpack 帧）
  try {
    const protocol = new MessagePackHubProtocol();
    const messages = protocol.parseMessages(toArrayBuffer(buf), noopLogger);
    if (messages.length > 0) {
      return { mode: 'signalr', messages };
    }
  } catch {
    // 落到下面的回退
  }

  // 2) 回退：把整段当作裸 MessagePack 解码
  try {
    const value = decode(buf);
    return { mode: 'raw-msgpack', messages: [value] };
  } catch {
    throw new ParseError('PARSE_FAILED', '无法解析：既不是合法的 SignalR 消息，也不是有效的 MessagePack 数据');
  }
}

/**
 * 顶层入口：base64 字符串 → 解析结果。
 */
export function parseMessage(base64: string): ParseResult {
  const buf = base64ToBuffer(base64);
  return parseBinary(buf);
}
