// 运行在页面主世界（MAIN world）、document_start 时机。
// 职责只有一个：被动记录页面自己那条 WebSocket 上的收发，然后送给内容脚本。
//
// 三条铁律：
// 1. 不新建任何连接；2. 不改动页面的数据流；3. 采集逻辑的任何异常都不能外抛到页面。
// 所以这里保持零第三方依赖，且每个切入点都包了 try/catch。
import { BRIDGE_SOURCE, type ConnInfo, type Direction, type HookEvent } from './shared/protocol';
import { bytesToBase64 } from './shared/base64';

(() => {
  const Native = window.WebSocket;
  // 没有 WebSocket 或已经装过（同一页面重复注入）时直接退出
  if (
    typeof Native !== 'function' ||
    (window as unknown as Record<string, unknown>).__signalrParserHooked
  ) {
    return;
  }
  (window as unknown as Record<string, unknown>).__signalrParserHooked = true;

  let seq = 0;
  let connCounter = 0;

  // 实例 → 连接 id。用 WeakMap 而不是给实例挂属性，避免污染页面可见的对象结构
  const connIds = new WeakMap<WebSocket, string>();

  // ——— 与内容脚本之间的私有通道 ———
  //
  // 绝不能用 window.postMessage 广播帧内容：那等于把页面所有 WebSocket 数据
  // （含 token 等敏感信息）喂给页面里的每一个第三方脚本。
  // 改为握手换取一个 MessageChannel 端口，此后数据只在这条私有通道上流动。
  //
  // 握手发生在 document_start，早于页面任何脚本执行，所以页面截获不到端口；
  // 且只认第一个送来的端口，后来者一律忽略。
  let port: MessagePort | null = null;
  let degraded = false;
  const backlog: HookEvent[] = [];
  const MAX_BACKLOG = 500;

  /** 降级路径：广播给整个页面。页面脚本能看到帧内容，所以界面上会明确提示 */
  function broadcast(event: HookEvent): void {
    try {
      window.postMessage({ source: BRIDGE_SOURCE, kind: 'event', event }, '*');
    } catch {
      /* 忽略 */
    }
  }

  function post(event: HookEvent): void {
    if (port) {
      try {
        port.postMessage(event);
      } catch {
        /* 通道已关闭 */
      }
      return;
    }
    if (degraded) {
      broadcast(event);
      return;
    }
    if (backlog.length < MAX_BACKLOG) backlog.push(event);
  }

  function acceptPort(incoming: MessagePort): void {
    if (port) return; // 只认第一个，防止页面事后顶替
    port = incoming;
    backlog.forEach((event) => {
      try {
        incoming.postMessage(event);
      } catch {
        /* 忽略 */
      }
    });
    backlog.length = 0;
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const data = ev.data as { source?: string; kind?: string } | null;
    if (!data || data.source !== BRIDGE_SOURCE || data.kind !== 'port') return;
    const incoming = ev.ports[0];
    if (incoming) acceptPort(incoming);
  });

  // 两个 content script 谁先跑不确定，所以喊到对方应答为止（约 200ms 内）
  let helloTries = 0;
  function requestPort(): void {
    if (port) return;
    if (helloTries++ > 20) {
      // 私有通道始终建不起来（环境不支持端口转移之类）。
      // 功能优先：退回广播，同时把降级状态一路带到界面上，让用户知道帧内容此刻是页面可见的。
      degraded = true;
      backlog.forEach(broadcast);
      backlog.length = 0;
      return;
    }
    try {
      window.postMessage({ source: BRIDGE_SOURCE, kind: 'hello' }, '*');
    } catch {
      /* 忽略 */
    }
    setTimeout(requestPort, 10);
  }
  requestPort();

  // ——— 采集 ———

  /** 同步可得的载荷立刻编码：页面随后可能复用同一段缓冲，晚一步拿到的就是被覆写的字节 */
  function encodeSync(data: unknown): string | null {
    if (typeof data === 'string') return bytesToBase64(new TextEncoder().encode(data));
    if (data instanceof ArrayBuffer) return bytesToBase64(new Uint8Array(data));
    if (ArrayBuffer.isView(data)) {
      return bytesToBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    }
    return null;
  }

  // Blob 只能异步读，但它是不可变的，不存在被覆写的问题。
  // 队列保证异步读出来的帧仍按到达顺序上报（seq 在 record 的同步时刻就分配好了）。
  let queue: Promise<void> = Promise.resolve();

  function record(connId: string, dir: Direction, data: unknown): void {
    const seq0 = seq++;
    const time = Date.now();

    const encoded = encodeSync(data);
    if (encoded !== null) {
      queue = queue.then(() => {
        post({ kind: 'frame', frame: { seq: seq0, connId, dir, time, data: encoded } });
      });
      return;
    }

    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      queue = queue.then(async () => {
        try {
          const bytes = new Uint8Array(await data.arrayBuffer());
          post({ kind: 'frame', frame: { seq: seq0, connId, dir, time, data: bytesToBase64(bytes) } });
        } catch {
          /* 单帧读取失败不影响后续 */
        }
      });
    }
  }

  class PatchedWebSocket extends Native {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      try {
        const id = `ws-${++connCounter}`;
        connIds.set(this, id);

        const conn: ConnInfo = {
          id,
          url: String(url),
          status: 'open',
          startTime: Date.now(),
        };
        post({ kind: 'open', conn });

        // 只读监听，不阻止事件传播，页面自身的 handler 不受影响
        this.addEventListener('message', (ev) => record(id, 'in', (ev as MessageEvent).data));
        this.addEventListener('close', (ev) => {
          post({ kind: 'status', connId: id, status: 'closed', closeCode: (ev as CloseEvent).code });
        });
        this.addEventListener('error', () => {
          post({ kind: 'status', connId: id, status: 'error' });
        });
      } catch {
        /* 采集装配失败也要让连接本身正常可用 */
      }
    }

    send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
      try {
        const id = connIds.get(this);
        if (id) record(id, 'out', data);
      } catch {
        /* 记录失败绝不能挡住真正的发送 */
      }
      super.send(data);
    }
  }

  // 让页面里的特征检测（name / toString）看起来与原生一致，避免被误判为环境异常
  try {
    Object.defineProperty(PatchedWebSocket, 'name', { value: 'WebSocket' });
    PatchedWebSocket.toString = () => Native.toString();
  } catch {
    /* 无所谓，失败不影响功能 */
  }

  window.WebSocket = PatchedWebSocket as unknown as typeof WebSocket;
})();
