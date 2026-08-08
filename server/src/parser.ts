import { MessagePackHubProtocol } from '@microsoft/signalr-protocol-msgpack';
import { decode } from '@msgpack/msgpack';

// 错误码，供 HTTP 层映射状态码
export type ParseErrorCode = 'EMPTY_INPUT' | 'INVALID_BASE64' | 'INVALID_INPUT' | 'PARSE_FAILED';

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
// 输入格式：base64（浏览器复制）或 hex（抓包工具复制）
export type InputFormat = 'base64' | 'hex';

export interface ParseResult {
  mode: ParseMode;
  inputFormat: InputFormat;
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

/**
 * 自动识别 base64 / hex 并还原为二进制。
 * hex 兼容抓包工具常见的分隔符（空格、冒号、逗号、连字符）和 0x 前缀。
 */
export function decodeInput(raw: string): { buf: Buffer; format: InputFormat } {
  const s = raw.trim();
  if (!s) {
    throw new ParseError('EMPTY_INPUT', '输入不能为空');
  }

  // hex 归一化：去掉 0x 前缀与常见分隔符，剩下应是纯 hex 数字
  const hexCleaned = s.replace(/0x/gi, '').replace(/[\s:,\-]/g, '');
  const isHexChars = /^[0-9a-fA-F]+$/.test(hexCleaned);
  // 带分隔符/前缀，基本可判定用户复制的就是 hex（base64 串里不会有这些）
  const looksLikeHex = /[\s:,]|0x/i.test(s);
  // 含 base64 专属字符（G-Z/g-z/+//=，这些超出 hex 字符集）
  const hasBase64OnlyChar = /[G-Zg-z+/=]/.test(s.replace(/\s/g, ''));

  // 1) 明显是 hex：带分隔符且全为 hex 字符
  if (looksLikeHex && isHexChars) {
    if (hexCleaned.length % 2 !== 0) {
      throw new ParseError('INVALID_INPUT', 'hex 长度必须为偶数（每字节两位）');
    }
    return { buf: Buffer.from(hexCleaned, 'hex'), format: 'hex' };
  }

  // 2) 含 base64 专属字符 → 按 base64 解
  if (hasBase64OnlyChar) {
    return { buf: base64ToBuffer(s), format: 'base64' };
  }

  // 3) 纯 hex 字符、无分隔符：歧义，优先 hex（真实 base64 消息极少全落在 0-9a-f）
  if (isHexChars && hexCleaned.length % 2 === 0) {
    return { buf: Buffer.from(hexCleaned, 'hex'), format: 'hex' };
  }

  // 4) 兜底按 base64 校验（会抛 INVALID_BASE64）
  return { buf: base64ToBuffer(s), format: 'base64' };
}

// Buffer 转成协议需要的 ArrayBuffer（按实际视图切片，避免带上多余字节）
// slice 的类型是 ArrayBufferLike，但 Node 的 Buffer 底层不会是 SharedArrayBuffer，故断言收窄
function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

/**
 * 解析二进制：优先用 SignalR MessagePack 协议，失败则回退裸 MessagePack。
 */
export function parseBinary(buf: Buffer): { mode: ParseMode; messages: unknown[] } {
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
 * 顶层入口：自动识别 base64/hex → 解析结果。
 */
export function parseMessage(input: string): ParseResult {
  const { buf, format } = decodeInput(input);
  const { mode, messages } = parseBinary(buf);
  return { mode, inputFormat: format, messages };
}
