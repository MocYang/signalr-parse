import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clampDock, dockSize, nearestDock, type Dock } from './docking';

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

const STORAGE_KEY = 'panel-frame';
const MARGIN = 16;

function defaultFrame(): Frame {
  const w = 440;
  const h = Math.min(640, document.documentElement.clientHeight - MARGIN * 2);
  return { x: Math.max(MARGIN, document.documentElement.clientWidth - w - MARGIN), y: MARGIN, w, h };
}

function clamp(f: Frame, collapsed: boolean): Frame {
  const w = Math.min(Math.max(300, f.w), document.documentElement.clientWidth);
  const h = Math.min(Math.max(220, f.h), document.documentElement.clientHeight);
  return {
    w, h,
    x: Math.min(Math.max(0, f.x), Math.max(0, document.documentElement.clientWidth - w)),
    y: Math.min(Math.max(0, f.y), Math.max(0, document.documentElement.clientHeight - (collapsed ? 54 : h))),
  };
}

/** 拖动时只改 ref 和 DOM，避免消息列表随每次 pointermove 重渲染。 */
export function usePanelFrame(autoDock = false) {
  const panelRef = useRef<HTMLDivElement>(null);
  const frame = useRef<Frame>(defaultFrame());
  const dock = useRef<Dock | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [dockEdge, setDockEdge] = useState<Dock['edge'] | null>(null);
  const moved = useRef(false);
  const gesture = useRef<{
    px: number; py: number; base: Frame; dock: Dock | null; resize: boolean;
  } | null>(null);

  const applyFrame = useCallback((isCollapsed: boolean) => {
    const el = panelRef.current;
    if (!el) return;
    const d = dock.current;
    const f = d ? { ...d, ...dockSize(d.edge) } : frame.current;
    el.style.left = `${f.x}px`;
    el.style.top = `${f.y}px`;
    el.style.width = `${f.w}px`;
    el.style.height = d || !isCollapsed ? `${f.h}px` : 'auto';
  }, []);

  const persist = useCallback((isCollapsed: boolean) => {
    chrome.storage.local.set({
      [STORAGE_KEY]: { ...frame.current, collapsed: isCollapsed, dock: dock.current },
    }).catch(() => {});
  }, []);

  useLayoutEffect(() => { applyFrame(false); }, [applyFrame]);

  useEffect(() => {
    let alive = true;
    chrome.storage.local.get(STORAGE_KEY).then((data) => {
      if (!alive) return;
      const saved = data[STORAGE_KEY] as (Frame & { collapsed?: boolean; dock?: Dock }) | undefined;
      if (!saved) return;
      const isCollapsed = Boolean(saved.collapsed);
      frame.current = clamp({ ...frame.current, ...saved }, isCollapsed);
      const d = saved.dock;
      if (isCollapsed && d && ['left', 'right', 'top', 'bottom'].includes(d.edge)
        && Number.isFinite(d.x) && Number.isFinite(d.y)) {
        dock.current = clampDock(d);
        setDockEdge(d.edge);
      }
      setCollapsed(isCollapsed);
      applyFrame(isCollapsed);
    }).catch(() => {});
    return () => { alive = false; };
  }, [applyFrame]);

  useEffect(() => {
    const onResize = () => {
      frame.current = clamp(frame.current, collapsed);
      if (dock.current) dock.current = clampDock(dock.current);
      applyFrame(collapsed);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [applyFrame, collapsed]);

  const tuck = () => {
    const el = panelRef.current;
    if (!el) return;
    dock.current = nearestDock(el.getBoundingClientRect());
    setDockEdge(dock.current.edge);
    setCollapsed(true);
    applyFrame(true);
    persist(true);
  };

  const beginGesture = (e: React.PointerEvent, resize: boolean) => {
    if (e.button !== 0) return;
    moved.current = false;
    gesture.current = {
      px: e.clientX, py: e.clientY, base: { ...frame.current },
      dock: dock.current ? { ...dock.current } : null, resize,
    };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 合成事件没有活动指针 */ }
    e.preventDefault();
  };

  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.head-actions')) return;
    beginGesture(e, false);
  };

  const onMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    if (!moved.current && Math.hypot(dx, dy) < 4) return;
    moved.current = true;
    if (g.dock) {
      const { w, h } = dockSize(g.dock.edge);
      dock.current = {
        edge: g.dock.edge,
        x: Math.max(0, Math.min(g.dock.x + dx, document.documentElement.clientWidth - w)),
        y: Math.max(0, Math.min(g.dock.y + dy, document.documentElement.clientHeight - h)),
      };
    } else {
      frame.current = clamp(g.resize
        ? { ...g.base, w: g.base.w + dx, h: g.base.h + dy }
        : { ...g.base, x: g.base.x + dx, y: g.base.y + dy }, collapsed);
    }
    applyFrame(collapsed);
  };

  const endGesture = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* 未捕获时无需释放 */ }
    if (moved.current && !g.resize && (dock.current || (collapsed && autoDock))) tuck();
    else persist(collapsed);
  };

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    frame.current = clamp(frame.current, next);
    applyFrame(next);
    persist(next);
  };

  const restore = (keyboard = false) => {
    // 拖拽后的合成 click 不能把刚吸附的标签立即展开。
    if (moved.current && !keyboard) { moved.current = false; return; }
    moved.current = false;
    const d = dock.current;
    if (!d) return;
    const { w, h } = dockSize(d.edge);
    frame.current = clamp({ ...frame.current, x: d.x + w / 2 - frame.current.w / 2,
      y: d.y + h / 2 - 27 }, false);
    dock.current = null;
    setDockEdge(null);
    setCollapsed(false);
    applyFrame(false);
    persist(false);
  };

  return {
    panelRef, collapsed, dockEdge, toggleCollapse, tuck, restore,
    dragProps: { onPointerDown: startDrag, onPointerMove: onMove, onPointerUp: endGesture, onPointerCancel: endGesture },
    resizeProps: {
      onPointerDown: (e: React.PointerEvent) => { e.stopPropagation(); beginGesture(e, true); },
      onPointerMove: onMove, onPointerUp: endGesture, onPointerCancel: endGesture,
    },
  };
}
