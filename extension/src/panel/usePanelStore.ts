import { useCallback, useEffect, useRef, useState } from 'react';
import { base64ToBytes } from '../shared/base64';
import { decodeFrame } from '../decode';
import {
  MAX_FRAMES,
  type ConnInfo,
  type Direction,
  type HookEvent,
  type ParserStore,
  type RawFrame,
} from '../shared/protocol';

/** 界面里的一行消息。一帧可能产出多行（粘连的多条消息、握手附注） */
export interface DisplayMessage {
  key: string;
  seq: number;
  dir: Direction;
  time: number;
  summary: string;
  /** SignalR 类型码，用于「隐藏心跳」 */
  typeCode?: number;
  /** 展开后的内容；握手附注这类没有正文的行为 undefined */
  detail?: string;
  searchText: string;
  /** 非普通消息的标记：握手结果、消息自带错误、无法解析 */
  tag?: 'handshake' | 'handshake-error' | 'error' | 'unparsed';
}

export interface PanelState {
  conns: ConnInfo[];
  messages: Map<string, DisplayMessage[]>;
  /** 采集通道退回了页面广播，界面需要提示 */
  degraded: boolean;
}

// 界面上每条连接保留的行数，与采集端的帧上限对齐
const MAX_ROWS = MAX_FRAMES;
// 批量提交窗口：高频消息时避免每帧一次渲染
const COMMIT_INTERVAL = 100;

const EMPTY: PanelState = { conns: [], messages: new Map(), degraded: false };

/** 不进 React state 的可变状态：改动频繁，且只在提交时才需要触发渲染 */
interface Mutable {
  conns: Map<string, ConnInfo>;
  messages: Map<string, DisplayMessage[]>;
  /** 已处理过首帧的「连接+方向」，key 形如 `ws-1:in` */
  handshakeDone: Set<string>;
  /** 已消费的最大 seq，用于快照与增量重叠时去重 */
  lastSeq: number;
  /** 每条连接的「清空」水位，低于它的帧被丢弃 */
  clearedBefore: Map<string, number>;
  /** 本轮有新消息的连接。提交时只给它们换新数组引用，下游 useMemo 才会重算 */
  dirty: Set<string>;
}

function createMutable(): Mutable {
  return {
    conns: new Map(),
    messages: new Map(),
    handshakeDone: new Set(),
    lastSeq: -1,
    clearedBefore: new Map(),
    dirty: new Set(),
  };
}

export function usePanelStore(store: ParserStore) {
  const [state, setState] = useState<PanelState>(EMPTY);
  const ref = useRef<Mutable>(createMutable());
  const commitTimer = useRef<number | null>(null);

  // 把可变状态复制一份交给 React（生成新引用才能触发渲染）。
  // 消息数组是原地 push 的（高频路径上省一次拷贝），所以这里要给改动过的连接换新引用，
  // 否则下游按引用比较的 useMemo 认不出变化。
  const commit = useCallback(() => {
    commitTimer.current = null;
    const m = ref.current;
    const messages = new Map(m.messages);
    m.dirty.forEach((id) => {
      const list = m.messages.get(id);
      if (list) messages.set(id, list.slice());
    });
    m.dirty.clear();
    setState({ conns: Array.from(m.conns.values()), messages, degraded: store.isDegraded() });
  }, [store]);

  const scheduleCommit = useCallback(() => {
    if (commitTimer.current === null) {
      commitTimer.current = window.setTimeout(commit, COMMIT_INTERVAL);
    }
  }, [commit]);

  /** 解码一帧并落进对应连接的消息列表 */
  const consumeFrame = useCallback((frame: RawFrame) => {
    const m = ref.current;
    if (frame.seq <= m.lastSeq) return; // 快照与增量重叠
    m.lastSeq = frame.seq;

    const cleared = m.clearedBefore.get(frame.connId);
    if (cleared !== undefined && frame.seq <= cleared) return;

    // 上行首帧是握手请求、下行首帧是握手响应，两个方向各判一次
    const dirKey = `${frame.connId}:${frame.dir}`;
    const expectHandshake = !m.handshakeDone.has(dirKey);
    m.handshakeDone.add(dirKey);

    // 解码链路上任何一步炸掉都只影响这一帧：
    // 这里若把异常抛出去，快照循环会中断在半路，订阅都来不及建立，整个面板就废了
    let decoded: ReturnType<typeof decodeFrame>;
    try {
      decoded = decodeFrame(base64ToBytes(frame.data), expectHandshake);
    } catch {
      decoded = { items: [], unparsed: { byteLength: 0, hex: '（帧数据损坏，无法读取）' } };
    }
    const { note, items, unparsed } = decoded;

    const rows: DisplayMessage[] = [];
    if (note) {
      rows.push({
        key: `${frame.seq}-n`,
        seq: frame.seq,
        dir: frame.dir,
        time: frame.time,
        summary: note.text,
        searchText: note.text.toLowerCase(),
        tag: note.level === 'error' ? 'handshake-error' : 'handshake',
      });
    }
    items.forEach((item, i) => {
      rows.push({
        key: `${frame.seq}-${i}`,
        seq: frame.seq,
        dir: frame.dir,
        time: frame.time,
        summary: item.summary,
        typeCode: item.typeCode,
        detail: item.json,
        searchText: item.searchText,
        tag: item.isError ? 'error' : undefined,
      });
    });
    if (unparsed) {
      rows.push({
        key: `${frame.seq}-u`,
        seq: frame.seq,
        dir: frame.dir,
        time: frame.time,
        summary: '无法解析',
        detail: `字节长度：${unparsed.byteLength}\n\n${unparsed.hex}`,
        searchText: '无法解析',
        tag: 'unparsed',
      });
    }
    if (rows.length === 0) return;

    const list = m.messages.get(frame.connId) ?? [];
    list.push(...rows);
    if (list.length > MAX_ROWS) list.splice(0, list.length - MAX_ROWS);
    m.messages.set(frame.connId, list);
    m.dirty.add(frame.connId);
  }, []);

  const applyEvent = useCallback(
    (event: HookEvent) => {
      const m = ref.current;
      if (event.kind === 'open') {
        m.conns.set(event.conn.id, event.conn);
        if (!m.messages.has(event.conn.id)) m.messages.set(event.conn.id, []);
        return;
      }
      if (event.kind === 'frame') {
        consumeFrame(event.frame);
        return;
      }
      const conn = m.conns.get(event.connId);
      if (conn) {
        m.conns.set(event.connId, {
          ...conn,
          status: event.status,
          closeCode: event.closeCode ?? conn.closeCode,
        });
      }
    },
    [consumeFrame]
  );

  // 面板与采集缓冲同处一个隔离世界，先吃快照再订阅增量即可
  useEffect(() => {
    const { conns, frames } = store.snapshot();
    conns.forEach((c) => {
      ref.current.conns.set(c.id, c);
      if (!ref.current.messages.has(c.id)) ref.current.messages.set(c.id, []);
    });
    frames.forEach(consumeFrame);
    commit();

    const unsubscribe = store.subscribe((events) => {
      events.forEach(applyEvent);
      scheduleCommit();
    });

    return () => {
      unsubscribe();
      if (commitTimer.current !== null) clearTimeout(commitTimer.current);
      commitTimer.current = null;
    };
  }, [store, applyEvent, consumeFrame, commit, scheduleCommit]);

  const clear = useCallback(
    (connId: string) => {
      const m = ref.current;
      m.messages.set(connId, []);
      m.clearedBefore.set(connId, m.lastSeq);
      m.dirty.add(connId);
      commit();
    },
    [commit]
  );

  return { ...state, clear };
}
