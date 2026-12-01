import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DisplayMessage } from '../usePanelStore';

function highlight(text: string, keyword: string): ReactNode {
  if (!keyword) return text;
  const result: ReactNode[] = [];
  const lower = text.toLowerCase();
  const query = keyword.toLowerCase();
  let start = 0;
  let index = lower.indexOf(query, start);
  while (index !== -1) {
    result.push(text.slice(start, index), <mark key={index}>{text.slice(index, index + keyword.length)}</mark>);
    start = index + keyword.length;
    index = lower.indexOf(query, start);
  }
  result.push(text.slice(start));
  return result;
}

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
  keyword,
}: {
  messages: DisplayMessage[];
  total: number;
  hasConn: boolean;
  keyword: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLElement | null>(null);
  const previousKeyword = useRef(keyword);
  const [position, setPosition] = useState({ current: 0, total: 0 });

  function selectMatch(mark: HTMLElement, marks: HTMLElement[]) {
    activeRef.current?.classList.remove('is-current');
    activeRef.current = mark;
    mark.classList.add('is-current');
    const item = mark.closest('details');
    if (item) item.open = true;
    const detail = mark.closest<HTMLElement>('.msg-detail');
    if (detail) detail.scrollTop += mark.getBoundingClientRect().top - detail.getBoundingClientRect().top - detail.clientHeight / 2;
    const list = listRef.current;
    if (list) list.scrollTop += mark.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
    setPosition({ current: marks.indexOf(mark) + 1, total: marks.length });
  }

  useLayoutEffect(() => {
    const marks = Array.from(listRef.current?.querySelectorAll<HTMLElement>('mark') ?? []);
    const changed = previousKeyword.current !== keyword;
    previousKeyword.current = keyword;
    if (marks.length && (changed || !activeRef.current || !marks.includes(activeRef.current))) {
      selectMatch(marks[0], marks);
    } else {
      if (!marks.length) activeRef.current = null;
      setPosition({ current: activeRef.current ? marks.indexOf(activeRef.current) + 1 : 0, total: marks.length });
    }
  }, [messages, keyword]);

  function moveMatch(direction: number) {
    const marks = Array.from(listRef.current?.querySelectorAll<HTMLElement>('mark') ?? []);
    if (!marks.length) return;
    const index = marks.indexOf(activeRef.current as HTMLElement);
    selectMatch(marks[(index + direction + marks.length) % marks.length], marks);
  }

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
    <>
    {keyword && (
      <div className="search-navigation">
        <span aria-live="polite">{position.current} / {position.total}</span>
        <button type="button" onClick={() => moveMatch(-1)} disabled={!position.total} aria-label="上一个匹配">↑</button>
        <button type="button" onClick={() => moveMatch(1)} disabled={!position.total} aria-label="下一个匹配">↓</button>
      </div>
    )}
    <div className={`stream-list ${keyword ? 'is-searching' : ''}`} ref={listRef}>
      {/* 倒序：最新的在最上面 */}
      {messages
        .slice()
        .reverse()
        .map((msg) => (
          <details key={`${msg.key}-${Boolean(keyword)}`} open={keyword ? true : undefined} className={`stream-item ${msg.tag ? `is-${msg.tag}` : ''}`}>
            <summary>
              <span className="msg-time">{formatTime(msg.time)}</span>
              <span className={`msg-dir dir-${msg.dir}`}>{msg.dir === 'in' ? '↓' : '↑'}</span>
              <span className="msg-summary">{highlight(msg.summary, keyword)}</span>
            </summary>
            {msg.detail && <pre className="msg-detail">{highlight(msg.detail, keyword)}</pre>}
          </details>
        ))}
    </div>
    </>
  );
}
