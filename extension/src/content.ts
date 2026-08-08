// 运行在隔离世界（ISOLATED world），常驻每个页面，负责三件事：
//   1. 与主世界的注入脚本握手，建立一条私有通道
//   2. 接住采集事件，维护环形缓冲
//   3. 响应图标点击：面板已在就切换显隐，不在就让 background 去注入
//
// 缓冲留在这里而不是 background：MV3 的 service worker 空闲就被回收、状态会丢；
// 放内容脚本还白拿「按标签页隔离」和「页面刷新自动清空」。
// 面板被注入到同一个隔离世界，直接读下面这个 store 即可，无需任何跨进程通信。
import {
  BRIDGE_SOURCE,
  MAX_FRAMES,
  PUSH_INTERVAL,
  type ConnInfo,
  type ConnStatus,
  type HookEvent,
  type ParserStore,
  type RawFrame,
} from './shared/protocol';

const conns = new Map<string, ConnInfo>();
const framesByConn = new Map<string, RawFrame[]>();
const subscribers = new Set<(events: HookEvent[]) => void>();

// 待推送的增量，攒一个小窗口再发，避免高频消息把面板刷爆
let pending: HookEvent[] = [];
let flushTimer: number | null = null;

function flush(): void {
  flushTimer = null;
  if (pending.length === 0) return;
  const batch = pending;
  pending = [];
  subscribers.forEach((fn) => {
    try {
      fn(batch);
    } catch {
      /* 订阅者自己的异常不能影响采集 */
    }
  });
}

function scheduleFlush(): void {
  if (flushTimer === null) flushTimer = window.setTimeout(flush, PUSH_INTERVAL);
}

const STATUSES: ConnStatus[] = ['open', 'closed', 'error'];

/**
 * 通道另一头理论上只有注入脚本，但页面若抢在我们之前伪造过握手，
 * 送进来的就是任意数据。全部字段校验后再落库，绝不直接解引用。
 */
function isHookEvent(value: unknown): value is HookEvent {
  if (!value || typeof value !== 'object') return false;
  const e = value as Record<string, unknown>;

  if (e.kind === 'open') {
    const c = e.conn as Record<string, unknown> | undefined;
    return Boolean(c) && typeof c!.id === 'string' && typeof c!.url === 'string';
  }
  if (e.kind === 'frame') {
    const f = e.frame as Record<string, unknown> | undefined;
    return (
      Boolean(f) &&
      typeof f!.connId === 'string' &&
      typeof f!.seq === 'number' &&
      typeof f!.time === 'number' &&
      typeof f!.data === 'string' &&
      (f!.dir === 'in' || f!.dir === 'out')
    );
  }
  if (e.kind === 'status') {
    return typeof e.connId === 'string' && STATUSES.includes(e.status as ConnStatus);
  }
  return false;
}

function apply(event: HookEvent): void {
  if (event.kind === 'open') {
    conns.set(event.conn.id, event.conn);
    framesByConn.set(event.conn.id, []);
    return;
  }

  if (event.kind === 'frame') {
    const list = framesByConn.get(event.frame.connId);
    if (!list) return; // 没登记过的连接，忽略
    list.push(event.frame);
    if (list.length > MAX_FRAMES) list.splice(0, list.length - MAX_FRAMES);
    return;
  }

  const conn = conns.get(event.connId);
  if (conn) {
    conn.status = event.status;
    if (typeof event.closeCode === 'number') conn.closeCode = event.closeCode;
  }
}

// 私有通道没建成、退回广播时置位，界面据此提示用户
let degraded = false;

const store: ParserStore = {
  snapshot() {
    const frames: RawFrame[] = [];
    framesByConn.forEach((list) => frames.push(...list));
    // 跨连接按全局 seq 排好序，面板拿到就能直接用
    frames.sort((a, b) => a.seq - b.seq);
    return { conns: Array.from(conns.values()), frames };
  },
  isDegraded: () => degraded,
  subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  },
};

window.__signalrParserStore = store;

// ——— 与注入脚本建立私有通道 ———
//
// 帧内容不能走 window.postMessage 广播，否则页面里任何第三方脚本都能收到。
// 这里造一条 MessageChannel，把另一端交给注入脚本，此后数据只在这条通道上走。
// 握手全程发生在 document_start，早于页面脚本执行。

function handle(event: unknown): void {
  if (!isHookEvent(event)) return;
  apply(event);
  // 没人在看时不必攒增量，面板打开时会拿到完整快照
  if (subscribers.size > 0) {
    pending.push(event);
    scheduleFlush();
  }
}

const channel = new MessageChannel();
// 私有通道上收到过东西，就说明它确实通了；此后广播路径一概不认
let channelLive = false;
channel.port1.onmessage = (ev) => {
  channelLive = true;
  handle(ev.data);
};

// 端口只能转交一次，转交后本地那份就失效了
let portSent = false;

window.addEventListener('message', (ev) => {
  if (ev.source !== window) return;
  const data = ev.data as { source?: string; kind?: string; event?: unknown } | null;
  if (!data || data.source !== BRIDGE_SOURCE) return;

  if (data.kind === 'hello') {
    if (portSent) return;
    portSent = true;
    window.postMessage({ source: BRIDGE_SOURCE, kind: 'port' }, '*', [channel.port2]);
    return;
  }

  // 降级路径：私有通道没建起来，注入脚本改用广播。功能可用，但页面脚本也能看到，
  // 所以记下这个状态一路传到界面上提示用户。
  //
  // 这条路是页面可以伪造的，所以卡两道：通道已通就直接不认；结构不合法也不认
  // （否则页面随便发一条垃圾消息就能让界面挂出降级警告）。
  // 通道从未建立时，页面确实能借这条路注入格式合法的假数据——但页面本来就能
  // 通过操纵自己的 WebSocket 制造任意「真」数据，这一层不构成新的攻击面。
  if (data.kind === 'event') {
    if (channelLive || !isHookEvent(data.event)) return;
    degraded = true;
    handle(data.event);
  }
});

// background 在用户点图标时问一句：面板在不在？在就自己切换，不在就等它注入
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if ((message as { kind?: string })?.kind !== 'toggle-panel') return;
  const panel = window.__signalrParserPanel;
  if (panel) panel.toggle();
  sendResponse({ handled: Boolean(panel) });
});
