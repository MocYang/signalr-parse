export default function FilterBar({
  keyword,
  onKeyword,
  hidePing,
  onHidePing,
  onClear,
  clearDisabled,
}: {
  keyword: string;
  onKeyword: (v: string) => void;
  hidePing: boolean;
  onHidePing: (v: boolean) => void;
  onClear: () => void;
  clearDisabled: boolean;
}) {
  return (
    <div className="filter-bar">
      <input
        className="filter-input"
        placeholder="过滤：方法名 / 类型 / 内容…"
        value={keyword}
        onChange={(e) => onKeyword(e.target.value)}
        spellCheck={false}
      />
      <label className="filter-toggle" title="Ping 心跳会刷屏，默认建议隐藏">
        <input type="checkbox" checked={hidePing} onChange={(e) => onHidePing(e.target.checked)} />
        隐藏心跳
      </label>
      <button type="button" className="clear-btn" onClick={onClear} disabled={clearDisabled}>
        清空
      </button>
    </div>
  );
}
