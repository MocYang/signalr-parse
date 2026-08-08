import { useState } from 'react';
import ManualParse from './tabs/ManualParse';
import LiveMonitor from './tabs/LiveMonitor';

type Tab = 'live' | 'manual';

export default function App() {
  const [tab, setTab] = useState<Tab>('live');

  return (
    <div className="app">
      <h1 className="app-title">SignalR 消息解析</h1>
      <p className="app-desc">实时监听 ws 连接，或手动粘贴 base64 单条解析。</p>

      <div className="tab-bar">
        <button className={`tab-btn ${tab === 'live' ? 'is-active' : ''}`} onClick={() => setTab('live')}>
          实时监听
        </button>
        <button className={`tab-btn ${tab === 'manual' ? 'is-active' : ''}`} onClick={() => setTab('manual')}>
          手动解析
        </button>
      </div>

      {/* 两个 Tab 都保持挂载，仅用 CSS 隐藏非活动的，避免切换时丢失连接与输入状态 */}
      <div className={`tab-panel ${tab === 'live' ? '' : 'is-hidden'}`}>
        <LiveMonitor />
      </div>
      <div className={`tab-panel ${tab === 'manual' ? '' : 'is-hidden'}`}>
        <ManualParse />
      </div>

      <footer className="app-footer">
        v{__APP_VERSION__} · 构建于 {__BUILD_TIME__}
      </footer>
    </div>
  );
}
