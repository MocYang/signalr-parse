import { useMemo, useState } from 'react';
import { usePanelStore } from './usePanelStore';
import { usePanelFrame } from './usePanelFrame';
import { useStoredFlag } from './useStoredFlag';
import { PING_TYPE } from '../decode/signalr';
import { MAX_FRAMES, type ParserStore } from '../shared/protocol';
import ConnectionList from './components/ConnectionList';
import FilterBar from './components/FilterBar';
import MessageStream from './components/MessageStream';

export default function Panel({ store, onClose }: { store: ParserStore; onClose: () => void }) {
  const { conns, messages, degraded, clear } = usePanelStore(store);
  const { panelRef, collapsed, toggleCollapse, dragProps, resizeProps } = usePanelFrame();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');
  const [hidePing, setHidePing] = useStoredFlag('hide-ping', true);

  // 优先用户选中项，否则第一条（连接是随页面动态出现的）
  const selected = useMemo(
    () => conns.find((c) => c.id === selectedId) ?? conns[0] ?? null,
    [conns, selectedId]
  );

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    messages.forEach((list, id) => map.set(id, list.length));
    return map;
  }, [messages]);

  const all = selected ? messages.get(selected.id) ?? [] : [];

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return all.filter((msg) => {
      if (hidePing && msg.typeCode === PING_TYPE) return false;
      if (kw && !msg.searchText.includes(kw)) return false;
      return true;
    });
  }, [all, keyword, hidePing]);

  return (
    <div ref={panelRef} className={`panel ${collapsed ? 'is-collapsed' : ''}`}>
      {/* 标题栏兼作拖动把手 */}
      <header className="panel-head" {...dragProps}>
        <div className="head-text">
          <span className="panel-title">SignalR 消息监听</span>
          <span className="panel-hint">
            {conns.length > 0
              ? `${conns.length} 条连接 · 每条保留最近 ${MAX_FRAMES} 条`
              : '本地解析，不联网'}
          </span>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={toggleCollapse}
            title={collapsed ? '展开' : '折叠'}
          >
            {collapsed ? '▾' : '▴'}
          </button>
          <button type="button" className="icon-btn" onClick={onClose} title="关闭（点扩展图标可再打开）">
            ✕
          </button>
        </div>
      </header>

      {!collapsed && (
        <>
          {degraded && (
            <div className="degraded-note" title="注入脚本与采集脚本之间的私有通道未能建立，已退回页面广播">
              ⚠ 采集通道已降级，此刻页面内的其他脚本也能看到这些帧
            </div>
          )}

          {conns.length > 0 && (
            <ConnectionList
              conns={conns}
              counts={counts}
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
            />
          )}

          <FilterBar
            keyword={keyword}
            onKeyword={setKeyword}
            hidePing={hidePing}
            onHidePing={setHidePing}
            onClear={() => selected && clear(selected.id)}
            clearDisabled={!selected || all.length === 0}
          />

          <MessageStream messages={filtered} total={all.length} hasConn={Boolean(selected)} />

          <div className="resize-handle" title="拖动调整大小" {...resizeProps} />
        </>
      )}
    </div>
  );
}
