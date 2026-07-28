import { useMemo, useState } from 'react';
import { useSockets, type SocketConn, type ConnStatus } from '../live/useSockets';
import { typeName } from '../live/signalr';

// 状态点的中文与样式类
const STATUS_LABEL: Record<ConnStatus, string> = {
  connecting: '连接中',
  open: '已连接',
  closed: '已断开',
  error: '出错',
};

// URL 简写：只显示 host + 路径末段，完整地址放 title
function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    const lastSeg = u.pathname.split('/').filter(Boolean).pop() || u.pathname;
    return `${u.host}/${lastSeg}`;
  } catch {
    return url;
  }
}

// 从解析出的消息里取一句摘要（有 target 显示 target）
function messageSummary(data: unknown): string {
  const obj = data as { type?: unknown; target?: unknown };
  const name = typeName(obj?.type);
  return obj?.target ? `${name} · ${String(obj.target)}` : name;
}

export default function LiveMonitor() {
  const { sockets, add, disconnect, reconnect, remove, clearMessages } = useSockets();
  const [url, setUrl] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // 当前选中的连接：优先选中项，否则第一个
  const selected = useMemo(
    () => sockets.find((s) => s.id === selectedId) ?? sockets[0] ?? null,
    [sockets, selectedId]
  );

  function handleAdd() {
    const value = url.trim();
    if (!/^wss?:\/\//i.test(value)) return; // 只接受 ws/wss
    add(value);
    setUrl('');
  }

  return (
    <div className="live-monitor">
      <div className="live-add-bar">
        <input
          className="url-input"
          placeholder="粘贴完整 ws/wss 连接地址（含 access_token）…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          spellCheck={false}
        />
        <button className="parse-btn" onClick={handleAdd} disabled={!url.trim()}>
          添加连接
        </button>
      </div>

      {sockets.length === 0 ? (
        <div className="live-empty">还没有连接，粘贴一个 ws 地址开始监听。</div>
      ) : (
        <div className="live-body">
          <SocketList
            sockets={sockets}
            selectedId={selected?.id ?? null}
            onSelect={setSelectedId}
            onDisconnect={disconnect}
            onReconnect={reconnect}
            onRemove={remove}
          />
          <MessageStream conn={selected} onClear={clearMessages} />
        </div>
      )}
    </div>
  );
}

// 左侧连接列表
function SocketList({
  sockets,
  selectedId,
  onSelect,
  onDisconnect,
  onReconnect,
  onRemove,
}: {
  sockets: SocketConn[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDisconnect: (id: string) => void;
  onReconnect: (id: string, url: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="socket-list">
      {sockets.map((s) => (
        <div
          key={s.id}
          className={`socket-item ${s.id === selectedId ? 'is-active' : ''}`}
          onClick={() => onSelect(s.id)}
          title={s.url}
        >
          <div className="socket-item-head">
            <span className={`status-dot status-${s.status}`} />
            <span className="socket-url">{shortUrl(s.url)}</span>
          </div>
          <div className="socket-item-meta">
            <span>{STATUS_LABEL[s.status]}</span>
            <span>{s.messages.length} 条</span>
          </div>
          <div className="socket-item-actions" onClick={(e) => e.stopPropagation()}>
            {s.status === 'open' || s.status === 'connecting' ? (
              <button onClick={() => onDisconnect(s.id)}>断开</button>
            ) : (
              <button onClick={() => onReconnect(s.id, s.url)}>重连</button>
            )}
            <button onClick={() => onRemove(s.id)}>删除</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// 右侧消息流：最新在上，每条可折叠
function MessageStream({
  conn,
  onClear,
}: {
  conn: SocketConn | null;
  onClear: (id: string) => void;
}) {
  if (!conn) return <div className="message-stream" />;

  return (
    <div className="message-stream">
      <div className="stream-head">
        {conn.error ? (
          <span className="stream-error">{conn.error}</span>
        ) : (
          <span className="stream-count">共 {conn.messages.length} 条消息（保留最近 300）</span>
        )}
        <button className="clear-btn" onClick={() => onClear(conn.id)} disabled={!conn.messages.length}>
          清空
        </button>
      </div>

      <div className="stream-list">
        {conn.messages.length === 0 ? (
          <div className="stream-placeholder">等待消息…（服务器推送时会实时显示）</div>
        ) : (
          // 倒序：最新的在最上面
          conn.messages
            .slice()
            .reverse()
            .map((m) => (
              <details key={m.seq} className="stream-item">
                <summary>
                  <span className="msg-time">{m.time}</span>
                  <span className="msg-summary">{messageSummary(m.data)}</span>
                </summary>
                <pre className="msg-json">{JSON.stringify(m.data, null, 2)}</pre>
              </details>
            ))
        )}
      </div>
    </div>
  );
}
