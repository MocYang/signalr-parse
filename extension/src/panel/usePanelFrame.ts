import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** 面板的位置与尺寸 */
interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

const STORAGE_KEY = 'panel-frame';
const MIN_W = 300;
const MIN_H = 220;
const MARGIN = 16;

function defaultFrame(): Frame {
  const w = 440;
  const h = Math.min(640, window.innerHeight - MARGIN * 2);
  return { x: Math.max(MARGIN, window.innerWidth - w - MARGIN), y: MARGIN, w, h };
}

/** 窗口变小或存档来自更大的屏幕时，把面板拉回可见范围 */
function clamp(f: Frame): Frame {
  const w = Math.max(MIN_W, Math.min(f.w, window.innerWidth - MARGIN));
  const h = Math.max(MIN_H, Math.min(f.h, window.innerHeight - MARGIN));
  return {
    w,
    h,
    x: Math.min(Math.max(0, f.x), Math.max(0, window.innerWidth - w)),
    // 至少露出标题栏，不让面板被拖出屏幕外找不回来
    y: Math.min(Math.max(0, f.y), Math.max(0, window.innerHeight - 40)),
  };
}

/**
 * 面板的拖动、缩放与折叠。
 *
 * 位置尺寸只存在 ref 里、拖动时直接改 DOM style——消息流可能有几百行，
 * 每移动一像素就重渲染一次会卡；只有折叠状态需要真正的重渲染。
 */
export function usePanelFrame() {
  const panelRef = useRef<HTMLDivElement>(null);
  const frame = useRef<Frame>(defaultFrame());
  const [collapsed, setCollapsed] = useState(false);
  // 拖动/缩放起点：指针位置 + 当时的面板位置尺寸
  const gesture = useRef<{ px: number; py: number; base: Frame } | null>(null);

  const applyFrame = useCallback((isCollapsed: boolean) => {
    const el = panelRef.current;
    if (!el) return;
    const f = frame.current;
    el.style.left = `${f.x}px`;
    el.style.top = `${f.y}px`;
    el.style.width = `${f.w}px`;
    // 折叠时只剩标题栏，高度交给内容决定
    el.style.height = isCollapsed ? 'auto' : `${f.h}px`;
  }, []);

  const persist = useCallback((isCollapsed: boolean) => {
    // 扩展重载后残留的孤儿内容脚本会让 storage 调用直接 reject
    chrome.storage.local
      .set({ [STORAGE_KEY]: { ...frame.current, collapsed: isCollapsed } })
      .catch(() => {
        /* 存不下就算了，不影响本次使用 */
      });
  }, []);

  // 先用默认位置画出来，避免首帧出现在左上角再跳走
  useLayoutEffect(() => {
    applyFrame(false);
  }, [applyFrame]);

  // 再读存档覆盖。读失败（孤儿内容脚本）时保持默认位置，不能让面板卡在原点
  useEffect(() => {
    let alive = true;
    chrome.storage.local
      .get(STORAGE_KEY)
      .then((data) => {
        if (!alive) return;
        const saved = data[STORAGE_KEY] as (Frame & { collapsed?: boolean }) | undefined;
        if (!saved) return;
        frame.current = clamp({ ...frame.current, ...saved });
        const isCollapsed = Boolean(saved.collapsed);
        setCollapsed(isCollapsed);
        applyFrame(isCollapsed);
      })
      .catch(() => {
        /* 读不到就用默认布局 */
      });
    return () => {
      alive = false;
    };
  }, [applyFrame]);

  // 窗口尺寸变化时拉回可见范围
  useEffect(() => {
    const onResize = () => {
      frame.current = clamp(frame.current);
      applyFrame(collapsed);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [applyFrame, collapsed]);

  const beginGesture = (e: React.PointerEvent) => {
    // 先记手势起点，再尝试捕获指针——捕获失败不该让整个拖动失效
    gesture.current = { px: e.clientX, py: e.clientY, base: { ...frame.current } };
    // 捕获后即使指针移出把手也能继续收到 move
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* 没有活动指针（如合成事件）时忽略，靠冒泡的 move 事件照样能拖 */
    }
    e.preventDefault();
  };

  const startDrag = (e: React.PointerEvent) => {
    // 标题栏上的按钮不该触发拖动
    if ((e.target as HTMLElement).closest('button')) return;
    beginGesture(e);
  };

  const onDragMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    frame.current = clamp({
      ...frame.current,
      x: g.base.x + (e.clientX - g.px),
      y: g.base.y + (e.clientY - g.py),
    });
    applyFrame(collapsed);
  };

  const startResize = (e: React.PointerEvent) => {
    e.stopPropagation();
    beginGesture(e);
  };

  const onResizeMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    frame.current = clamp({
      ...frame.current,
      w: g.base.w + (e.clientX - g.px),
      h: g.base.h + (e.clientY - g.py),
    });
    applyFrame(false);
  };

  const endGesture = (e: React.PointerEvent) => {
    if (!gesture.current) return;
    gesture.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* 没捕获成功过，自然也无需释放 */
    }
    persist(collapsed);
  };

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    applyFrame(next);
    persist(next);
  };

  return {
    panelRef,
    collapsed,
    toggleCollapse,
    dragProps: { onPointerDown: startDrag, onPointerMove: onDragMove, onPointerUp: endGesture },
    resizeProps: {
      onPointerDown: startResize,
      onPointerMove: onResizeMove,
      onPointerUp: endGesture,
    },
  };
}
