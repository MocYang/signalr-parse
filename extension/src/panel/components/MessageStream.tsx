import type { DisplayMessage } from '../usePanelStore';

// 只格式化到秒 + 毫秒，高频消息下毫秒很有用
function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

export default function MessageStream({
  messages,
  total,
  hasConn,
}: {
  messages: DisplayMessage[];
  total: number;
  hasConn: boolean;
}) {
  if (!hasConn) {
    return (
      <div className="stream-empty">
        当前页面还没有 WebSocket 连接。
        <br />
        等页面自己发起连接后会自动出现在上方列表。
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="stream-empty">
        {total === 0 ? '等待消息…（页面收发时会实时显示）' : '当前过滤条件下没有匹配的消息。'}
      </div>
    );
  }

  return (
    <div className="stream-list">
      {/* 倒序：最新的在最上面 */}
      {messages
        .slice()
        .reverse()
        .map((msg) => (
          <details key={msg.key} className={`stream-item ${msg.tag ? `is-${msg.tag}` : ''}`}>
            <summary>
              <span className="msg-time">{formatTime(msg.time)}</span>
              <span className={`msg-dir dir-${msg.dir}`}>{msg.dir === 'in' ? '↓' : '↑'}</span>
              <span className="msg-summary">{msg.summary}</span>
            </summary>
            {msg.detail && <pre className="msg-detail">{msg.detail}</pre>}
          </details>
        ))}
    </div>
  );
}
