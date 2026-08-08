// SignalR 协议中与帧结构相关的小工具，从 web/src/live/signalr.ts 移植。
// 扩展是被动监听，不需要发握手与心跳，故只保留「读」的部分。

/** 记录分隔符 (Record Separator)，SignalR 用它结束握手 JSON */
const RECORD_SEPARATOR = 0x1e;

/**
 * 握手帧的 JSON 内容。
 * 上行是请求（带 protocol/version），下行是响应（空对象表示成功，带 error 表示失败）。
 */
export interface Handshake {
  protocol?: string;
  version?: number;
  error?: string;
}

/**
 * 处理连接的第一帧：可能是握手，也可能握手与首条业务消息粘在一起。
 * 返回解析出的握手内容（不是握手则为 undefined），以及剥离握手后剩余的 msgpack 字节。
 */
export function splitHandshake(bytes: Uint8Array): {
  handshake?: Handshake;
  rest: Uint8Array | null;
} {
  const sep = bytes.indexOf(RECORD_SEPARATOR);

  // 没有分隔符：不是握手帧，整帧当作 msgpack
  if (sep === -1) return { rest: bytes };

  const head = new TextDecoder().decode(bytes.subarray(0, sep)).trim();
  // 握手一定是个 JSON 对象。不先卡这一道的话，`JSON.parse` 会把 "31" 这种
  // 恰好落在分隔符前的裸数字也解析成功，msgpack 帧就被误判成握手、前导字节被吃掉。
  if (!head.startsWith('{')) return { rest: bytes };

  try {
    const parsed: unknown = JSON.parse(head);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { rest: bytes };
    }
    // 分隔符之后若还有字节，即粘在一起的首条业务消息
    const rest = sep + 1 < bytes.length ? bytes.subarray(sep + 1) : null;
    return { handshake: parsed as Handshake, rest };
  } catch {
    // 开头不是合法握手 JSON，整帧当作 msgpack
    return { rest: bytes };
  }
}

// SignalR 消息类型 → 中文名，用于列表摘要
const TYPE_NAMES: Record<number, string> = {
  1: 'Invocation 调用',
  2: 'StreamItem 流数据',
  3: 'Completion 完成',
  4: 'StreamInvocation 流调用',
  5: 'CancelInvocation 取消',
  6: 'Ping 心跳',
  7: 'Close 关闭',
};

/** Ping 心跳的类型码，界面用它做「隐藏心跳」过滤 */
export const PING_TYPE = 6;

export function typeName(type: unknown): string {
  return typeof type === 'number' ? TYPE_NAMES[type] ?? `类型 ${type}` : '未知';
}
