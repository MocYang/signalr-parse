import { useState } from 'react';

// 后端返回结构
interface ParseSuccess {
  ok: true;
  mode: 'signalr' | 'raw-msgpack';
  messages: unknown[];
}
interface ParseFailure {
  ok: false;
  code?: string;
  error: string;
}
type ParseResponse = ParseSuccess | ParseFailure;

const SAMPLE = 'N5UBgKEwtUdldExvZ2ljc0VuYWJsZVZhbHVlc5G6MDFLV1pTMTBEUDlCUjIxMDE2WEhaUjBGUEI=';

export default function App() {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<ParseSuccess | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 提交解析：非空校验 → 调后端 → 分成功/失败展示
  async function handleParse() {
    const data = input.trim();
    if (!data) {
      setError('请先粘贴要解析的 base64 消息');
      setResult(null);
      return;
    }

    setLoading(true);
    setError('');
    setResult(null);

    try {
      const resp = await fetch('/api/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data }),
      });
      const json: ParseResponse = await resp.json();

      if (json.ok) {
        setResult(json);
      } else {
        setError(json.error || '解析失败');
      }
    } catch {
      setError('请求失败，请确认后端服务已启动');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <h1 className="app-title">SignalR 消息解析</h1>
      <p className="app-desc">粘贴浏览器复制出的 base64 二进制消息，解析出真实消息体。</p>

      <textarea
        className="input-box"
        placeholder="在此粘贴 base64 消息…"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        spellCheck={false}
      />

      <div className="action-bar">
        <button className="parse-btn" onClick={handleParse} disabled={loading}>
          {loading ? '解析中…' : '解析'}
        </button>
        <button className="sample-btn" onClick={() => setInput(SAMPLE)} type="button">
          填入示例
        </button>
      </div>

      {error && <div className="error-box">{error}</div>}

      {result && (
        <div className="result-box">
          <div className="result-meta">
            解析模式：<span className="result-mode">{result.mode}</span>
            ，共 {result.messages.length} 条消息
          </div>
          <pre className="result-json">{JSON.stringify(result.messages, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}
