import { useCallback, useEffect, useRef, useState } from 'react';
import { parseBase64 } from '../api';
import { HANDSHAKE_REQUEST, pingFrame, bytesToBase64, splitHandshake } from './signalr';

export type ConnStatus = 'connecting' | 'open' | 'closed' | 'error';

// 单条已解析出的消息（一个 ws 帧可能解析出多条）
export interface LiveMessage {
  seq: number;
  time: string;
  mode: string;
  data: unknown;
}

// 界面可见的连接状态
export interface SocketConn {
  id: string;
  url: string;
  status: ConnStatus;
  messages: LiveMessage[];
  error?: string;
}

// 每连接消息上限，防止长时间监听导致内存与渲染爆炸
const MAX_MESSAGES = 300;
// 保活间隔
const PING_INTERVAL = 15000;

// 连接的运行时资源，不进 React state（不可序列化、变动不该触发渲染）
interface Runtime {
  ws: WebSocket;
  pingTimer: number;
  handshakeDone: boolean;
  seq: number;
  queue: Promise<void>; // 串行解析队列，保证消息按到达顺序入列
}

export function useSockets() {
  const [sockets, setSockets] = useState<SocketConn[]>([]);
  const runtimes = useRef<Map<string, Runtime>>(new Map());

  // 局部更新某个连接
  const patch = useCallback((id: string, fn: (s: SocketConn) => SocketConn) => {
    setSockets((prev) => prev.map((s) => (s.id === id ? fn(s) : s)));
  }, []);

  // 追加消息并按上限截断（保留最近的）
  const appendMessages = useCallback((id: string, msgs: LiveMessage[]) => {
    if (msgs.length === 0) return;
    setSockets((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const merged = s.messages.concat(msgs);
        const trimmed =
          merged.length > MAX_MESSAGES ? merged.slice(merged.length - MAX_MESSAGES) : merged;
        return { ...s, messages: trimmed };
      })
    );
  }, []);

  // 建立连接（新建或重连都走这里）
  const connect = useCallback(
    (id: string, url: string) => {
      // 若已有旧连接，先清理
      const old = runtimes.current.get(id);
      if (old) {
        clearInterval(old.pingTimer);
        try {
          old.ws.close();
        } catch {
          /* 忽略 */
        }
      }

      patch(id, (s) => ({ ...s, status: 'connecting', error: undefined }));

      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        patch(id, (s) => ({ ...s, status: 'error', error: 'URL 无效，无法建立连接' }));
        return;
      }
      ws.binaryType = 'arraybuffer';

      const rt: Runtime = {
        ws,
        pingTimer: 0,
        handshakeDone: false,
        seq: 0,
        queue: Promise.resolve(),
      };
      runtimes.current.set(id, rt);

      ws.onopen = () => {
        ws.send(HANDSHAKE_REQUEST); // 连上立刻发握手
        patch(id, (s) => ({ ...s, status: 'open' }));
        rt.pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(pingFrame());
        }, PING_INTERVAL);
      };

      // 解析单帧：剥离握手 → 转 base64 → 后端解析 → 入列
      const handleFrame = async (data: ArrayBuffer | string) => {
        // 二进制帧收到 ArrayBuffer，个别服务器握手响应走文本帧，统一成字节
        const incoming =
          typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);

        let payload: Uint8Array | null;
        if (!rt.handshakeDone) {
          const { handshakeError, rest } = splitHandshake(incoming);
          rt.handshakeDone = true;
          if (handshakeError) {
            patch(id, (s) => ({ ...s, status: 'error', error: `握手失败: ${handshakeError}` }));
            return;
          }
          payload = rest;
        } else {
          payload = incoming;
        }

        if (!payload || payload.byteLength === 0) return;

        const res = await parseBase64(bytesToBase64(payload));
        if (!res.ok) return; // 解析不了的控制帧直接忽略

        const time = new Date().toLocaleTimeString();
        const msgs: LiveMessage[] = res.messages.map((m) => ({
          seq: rt.seq++,
          time,
          mode: res.mode,
          data: m,
        }));
        appendMessages(id, msgs);
      };

      ws.onmessage = (ev) => {
        // 串到队列上，保证并发的解析请求按到达顺序落库
        rt.queue = rt.queue.then(() => handleFrame(ev.data as ArrayBuffer | string));
      };

      ws.onerror = () => {
        patch(id, (s) => ({ ...s, status: 'error', error: '连接出错（URL、token 或网络问题）' }));
      };

      ws.onclose = () => {
        clearInterval(rt.pingTimer);
        // 已经是 error 状态就不覆盖
        patch(id, (s) => (s.status === 'error' ? s : { ...s, status: 'closed' }));
      };
    },
    [patch, appendMessages]
  );

  const add = useCallback(
    (url: string) => {
      const id = crypto.randomUUID();
      setSockets((prev) => [...prev, { id, url, status: 'connecting', messages: [] }]);
      connect(id, url);
    },
    [connect]
  );

  const disconnect = useCallback((id: string) => {
    const rt = runtimes.current.get(id);
    if (rt) {
      clearInterval(rt.pingTimer);
      try {
        rt.ws.close();
      } catch {
        /* 忽略 */
      }
    }
  }, []);

  const reconnect = useCallback(
    (id: string, url: string) => {
      connect(id, url);
    },
    [connect]
  );

  const remove = useCallback(
    (id: string) => {
      disconnect(id);
      runtimes.current.delete(id);
      setSockets((prev) => prev.filter((s) => s.id !== id));
    },
    [disconnect]
  );

  const clearMessages = useCallback((id: string) => {
    setSockets((prev) => prev.map((s) => (s.id === id ? { ...s, messages: [] } : s)));
  }, []);

  // 组件卸载时关闭所有连接
  useEffect(() => {
    const map = runtimes.current;
    return () => {
      map.forEach((rt) => {
        clearInterval(rt.pingTimer);
        try {
          rt.ws.close();
        } catch {
          /* 忽略 */
        }
      });
      map.clear();
    };
  }, []);

  return { sockets, add, disconnect, reconnect, remove, clearMessages };
}
