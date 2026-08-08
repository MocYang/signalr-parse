// 面板入口：由 background 在用户点图标时注入（chrome.scripting.executeScript）。
// 注入目标是内容脚本所在的隔离世界，所以能直接拿到 window.__signalrParserStore。
//
// UI 挂在 Shadow DOM 里：页面的 CSS 进不来，面板的 CSS 也出不去；
// 宿主用 fixed 铺满视口但不吃事件，面板悬浮其中，页面布局完全不受影响。
import { createRoot } from 'react-dom/client';
import Panel from './panel/Panel';
import NeedsReload from './panel/NeedsReload';
import css from './panel/styles.css';

const HOST_ID = 'signalr-parser-panel-host';
const HIDDEN_CLASS = 'is-hidden';

(() => {
  // 连点图标会重复执行本脚本，这时只切换显隐
  const existing = window.__signalrParserPanel;
  if (existing) {
    existing.toggle();
    return;
  }

  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = css;
  const mount = document.createElement('div');
  shadow.append(style, mount);

  // 挂在 documentElement 上，避免个别页面对 body 做了 transform 之类影响 fixed 定位
  document.documentElement.appendChild(host);

  const hide = () => host.classList.add(HIDDEN_CLASS);
  window.__signalrParserPanel = {
    toggle: () => host.classList.toggle(HIDDEN_CLASS),
  };

  // 内容脚本没在这个页面跑过（扩展刚装好或刚重载，页面还没刷新），
  // 此时没有任何采集数据。与其静默什么都不做，不如明确告诉用户该刷新。
  const store = window.__signalrParserStore;
  createRoot(mount).render(
    store ? <Panel store={store} onClose={hide} /> : <NeedsReload onClose={hide} />
  );
})();
