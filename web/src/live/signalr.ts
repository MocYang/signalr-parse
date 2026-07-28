// SignalR MessagePack 协议在浏览器端所需的最小工具集
// 只做「连上 → 握手 → 收帧 → 保活」，解析交给后端

// 记录分隔符 (Record Separator)，SignalR 用它分隔握手 JSON
const RECORD_SEPARATOR = 0x1e;

// 握手请求：即使协议是 messagepack，握手本身固定是 JSON 文本，且必须以 0x1e 结尾
export const HANDSHAKE_REQUEST =
  JSON.stringify({ protocol: 'messagepack', version: 1 }) +
  String.fromCharCode(RECORD_SEPARATOR);

// Ping 保活帧：msgpack 编码的 [6]（0x91 0x06）加上 1 字节长度前缀 0x02
// 服务器长时间收不到客户端消息会断开，故需定期发送
export function pingFrame(): Uint8Array {
  return new Uint8Array([0x02, 0x91, 0x06]);
}

// Uint8Array → base64，分块处理避免 String.fromCharCode 对大数组爆栈
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * 处理连上后的第一帧：可能是握手响应，也可能握手响应与首条业务消息粘在一起。
 * 返回握手是否出错，以及剥离握手后剩余的 msgpack 字节（没有则为 null）。
 */
export function splitHandshake(bytes: Uint8Array): {
  handshakeError?: string;
  rest: Uint8Array | null;
} {
  const sep = bytes.indexOf(RECORD_SEPARATOR);

  // 没有分隔符：不是握手响应，整帧当作 msgpack
  if (sep === -1) return { rest: bytes };

  const head = new TextDecoder().decode(bytes.subarray(0, sep));
  try {
    const obj = JSON.parse(head) as { error?: string };
    // 分隔符之后若还有字节，即粘在一起的首条业务消息
    const rest = sep + 1 < bytes.length ? bytes.subarray(sep + 1) : null;
    return { handshakeError: obj.error, rest };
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

export function typeName(type: unknown): string {
  return typeof type === 'number' ? TYPE_NAMES[type] ?? `类型 ${type}` : '未知';
}
