export type DockEdge = 'left' | 'right' | 'top' | 'bottom';

export interface Dock {
  edge: DockEdge;
  x: number;
  y: number;
}

export function dockSize(edge: DockEdge) {
  return edge === 'left' || edge === 'right' ? { w: 28, h: 88 } : { w: 88, h: 28 };
}

export function clampDock(dock: Dock): Dock {
  const { w, h } = dockSize(dock.edge);
  const maxX = Math.max(0, document.documentElement.clientWidth - w);
  const maxY = Math.max(0, document.documentElement.clientHeight - h);
  return {
    edge: dock.edge,
    x: dock.edge === 'left' ? 0 : dock.edge === 'right' ? maxX : Math.max(0, Math.min(dock.x, maxX)),
    y: dock.edge === 'top' ? 0 : dock.edge === 'bottom' ? maxY : Math.max(0, Math.min(dock.y, maxY)),
  };
}

/** 比较面板四边到视口对应边的间距；展开、折叠和标签都使用实际盒子。 */
export function nearestDock(rect: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>): Dock {
  const edges: [DockEdge, number][] = [
    ['left', Math.abs(rect.left)],
    ['right', Math.abs(document.documentElement.clientWidth - rect.right)],
    ['top', Math.abs(rect.top)],
    ['bottom', Math.abs(document.documentElement.clientHeight - rect.bottom)],
  ];
  const edge = edges.reduce((best, next) => next[1] < best[1] ? next : best)[0];
  const { w, h } = dockSize(edge);
  const cx = (rect.left + rect.right) / 2;
  const cy = (rect.top + rect.bottom) / 2;
  return clampDock({ edge, x: cx - w / 2, y: cy - h / 2 });
}
