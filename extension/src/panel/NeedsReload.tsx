/**
 * 页面里没有采集脚本时显示的提示。
 *
 * 触发场景：扩展刚安装或刚重新加载，而这个标签页是在那之前打开的——
 * 采集脚本必须在 document_start 注入，对已存在的页面无能为力，只能刷新。
 */
export default function NeedsReload({ onClose }: { onClose: () => void }) {
  return (
    <div className="panel panel-notice">
      <header className="panel-head">
        <div className="head-text">
          <span className="panel-title">
            SignalR 消息监听 <span className="panel-version">v{__EXTENSION_VERSION__}</span>
          </span>
        </div>
        <div className="head-actions">
          <button type="button" className="icon-btn" onClick={onClose} title="关闭">
            ✕
          </button>
        </div>
      </header>
      <div className="notice-body">
        这个页面还没有采集脚本。
        <br />
        扩展安装或更新后需要<b>刷新页面</b>，采集才能从连接建立的那一刻开始。
        <button type="button" className="reload-btn" onClick={() => location.reload()}>
          刷新页面
        </button>
      </div>
    </div>
  );
}
