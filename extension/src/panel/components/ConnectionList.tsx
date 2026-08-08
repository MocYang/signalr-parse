import type { ConnInfo, ConnStatus } from '../../shared/protocol';

const STATUS_LABEL: Record<ConnStatus, string> = {
  open: '已连接',
  closed: '已断开',
  error: '出错',
};

/** 侧边栏很窄，地址只显示 host + 路径末段，完整地址走 title */
function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    const lastSeg = u.pathname.split('/').filter(Boolean).pop() ?? '';
    return lastSeg ? `${u.host}/${lastSeg}` : u.host;
  } catch {
    return url;
  }
}

export default function ConnectionList({
  conns,
  counts,
  selectedId,
  onSelect,
}: {
  conns: ConnInfo[];
  counts: Map<string, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="conn-list">
      {conns.map((conn) => (
        <button
          key={conn.id}
          type="button"
          className={`conn-item ${conn.id === selectedId ? 'is-active' : ''}`}
          onClick={() => onSelect(conn.id)}
          title={conn.url}
        >
          <span className={`status-dot status-${conn.status}`} />
          <span className="conn-url">{shortUrl(conn.url)}</span>
          <span className="conn-meta">
            {STATUS_LABEL[conn.status]} · {counts.get(conn.id) ?? 0}
          </span>
        </button>
      ))}
    </div>
  );
}
