// 解码层统一入口：给一帧原始字节，产出界面能直接渲染的结果。
import { bytesToHex } from '../shared/base64';
import { parseBinary, type ParseMode } from './parser';
import { splitHandshake, typeName, type Handshake } from './signalr';

/** 一条解析出来的消息 */
export interface DecodedItem {
  /** 折叠状态下显示的一句摘要 */
  summary: string;
  /** SignalR 消息类型码，界面据此过滤心跳 */
  typeCode?: number;
  /** 展开后显示的格式化 JSON */
  json: string;
  /** 命中关键字过滤用的小写全文 */
  searchText: string;
  /** 消息本身带 error（失败的 Completion、异常 Close），界面标红 */
  isError?: boolean;
}

/** 帧级别的附注，目前只有握手结果 */
export interface FrameNote {
  text: string;
  level: 'info' | 'error';
}

export interface DecodedFrame {
  note?: FrameNote;
  items: DecodedItem[];
  /** 两种方式都解不出来时的降级信息 */
  unparsed?: { byteLength: number; hex: string };
}

// msgpack 会解出 JSON 不认识的类型（二进制、BigInt、Map），统一转成可读形式
function jsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') return `${value}n`;
  if (value instanceof Uint8Array) return `<${value.length} bytes> ${bytesToHex(value, 16)}`;
  if (value instanceof Map) return Object.fromEntries(value);
  if (value instanceof Set) return Array.from(value);
  return value;
}

/** 同一个握手帧结构，上行是请求、下行是响应，靠字段区分 */
function describeHandshake(hs: Handshake): FrameNote {
  if (hs.error) return { text: `握手失败：${hs.error}`, level: 'error' };
  if (hs.protocol) {
    return { text: `握手请求：${hs.protocol} v${hs.version ?? '?'}`, level: 'info' };
  }
  return { text: '握手成功', level: 'info' };
}

// SignalR 服务端异常的固定套话，真正有用的信息（HubException 之类）在它后面
const SERVER_ERROR_PREFIX = /due to an error on the server\.\s*/i;

/** 摘要里只留错误的关键部分，套话丢掉；完整原文展开后仍能看到 */
function errorSummary(error: string): string {
  const parts = error.split(SERVER_ERROR_PREFIX);
  return (parts[1] || parts[0]).trim();
}

function toItem(message: unknown, mode: ParseMode): DecodedItem {
  const obj = message as {
    type?: unknown;
    target?: unknown;
    invocationId?: unknown;
    error?: unknown;
  };
  const typeCode = typeof obj?.type === 'number' ? obj.type : undefined;
  const isError = typeof obj?.error === 'string' && obj.error.length > 0;

  let summary: string;
  if (mode === 'raw-msgpack') {
    summary = '裸 MessagePack';
  } else {
    summary = typeName(obj?.type);
    if (obj?.target) summary += ` · ${String(obj.target)}`;
    // 请求与响应靠 invocationId 配对，消息一多光看时间对不上号
    if (obj?.invocationId) summary += ` #${String(obj.invocationId)}`;
    if (isError) summary += ` · ${errorSummary(String(obj.error))}`;
  }

  const json = JSON.stringify(message, jsonReplacer, 2) ?? String(message);
  return {
    summary,
    typeCode,
    json,
    searchText: `${summary}\n${json}`.toLowerCase(),
    isError: isError || undefined,
  };
}

/**
 * 解码一帧。
 * @param expectHandshake 该方向上的首帧才需要尝试剥离握手 JSON
 *   （上行首帧是握手请求、下行首帧是握手响应，两者要分别识别）
 */
export function decodeFrame(bytes: Uint8Array, expectHandshake: boolean): DecodedFrame {
  let payload: Uint8Array | null = bytes;
  let note: FrameNote | undefined;

  if (expectHandshake) {
    const { handshake, rest } = splitHandshake(bytes);
    if (handshake) {
      note = describeHandshake(handshake);
      payload = rest;
    }
  }

  // 握手帧里没有粘连业务消息，到此为止
  if (!payload || payload.byteLength === 0) {
    return { note, items: [] };
  }

  try {
    const { mode, messages } = parseBinary(payload);
    return { note, items: messages.map((m) => toItem(m, mode)) };
  } catch {
    // 解不出来不算错误，降级展示字节信息供人工判断
    return {
      note,
      items: [],
      unparsed: { byteLength: payload.byteLength, hex: bytesToHex(payload) },
    };
  }
}
