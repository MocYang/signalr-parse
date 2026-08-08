// 三段链路（页面注入脚本 → 内容脚本 → 面板）共用的消息契约与常量。
// 注入脚本与内容脚本会各自把这里的内容内联打包，所以这个文件必须保持零依赖。

/** window.postMessage 的来源标记，用于从页面自身的消息里挑出我们的 */
export const BRIDGE_SOURCE = 'signalr-parser-hook';

/** 每条连接保留的最大帧数，超出丢最旧的 */
export const MAX_FRAMES = 300;

/** 内容脚本合并推送的窗口（毫秒），高频消息时减少订阅者的唤醒次数 */
export const PUSH_INTERVAL = 60;

/** in = 服务端下行，out = 页面上行 */
export type Direction = 'in' | 'out';

export type ConnStatus = 'open' | 'closed' | 'error';

/** 一帧原始数据，载荷统一用 base64 传输 */
export interface RawFrame {
  /** 标签页内全局递增，用于排序与去重 */
  seq: number;
  connId: string;
  dir: Direction;
  /** Date.now() */
  time: number;
  data: string;
}

export interface ConnInfo {
  id: string;
  url: string;
  status: ConnStatus;
  startTime: number;
  closeCode?: number;
}

/** 注入脚本上报给内容脚本的事件 */
export type HookEvent =
  | { kind: 'open'; conn: ConnInfo }
  | { kind: 'frame'; frame: RawFrame }
  | { kind: 'status'; connId: string; status: ConnStatus; closeCode?: number };

/**
 * 内容脚本维护的采集仓库。
 *
 * 面板是按需注入到「同一个隔离世界」的，所以它直接拿这个对象订阅即可——
 * 不需要 port、不需要跨进程消息，也就没有序列化与时序问题。
 */
export interface ParserStore {
  snapshot(): { conns: ConnInfo[]; frames: RawFrame[] };
  subscribe(fn: (events: HookEvent[]) => void): () => void;
  /** 私有通道没建成、退回页面广播时为 true，界面要提示用户帧内容此刻页面可见 */
  isDegraded(): boolean;
}

/** 面板对外只暴露一个开关，供内容脚本响应图标点击 */
export interface PanelHandle {
  toggle(): void;
}

// 挂在隔离世界的 window 上，页面脚本访问不到，不会污染页面
declare global {
  interface Window {
    __signalrParserStore?: ParserStore;
    __signalrParserPanel?: PanelHandle;
  }
}
