import { useState } from 'react';
import { parseBase64, type ParseSuccess } from '../api';

const SAMPLE = 'N5UBgKEwtUdldExvZ2ljc0VuYWJsZVZhbHVlc5G6MDFLV1pTMTBEUDlCUjIxMDE2WEhaUjBGUEI=';

// 手动粘贴单条 base64 消息并解析
export default function ManualParse() {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<ParseSuccess | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleParse() {
    const data = input.trim();
    if (!data) {
      setError('请先粘贴要解析的消息（base64 或 hex）');
      setResult(null);
      return;
    }

    setLoading(true);
    setError('');
    setResult(null);

    try {
      const res = await parseBase64(data);
      if (res.ok) {
        setResult(res);
      } else {
        setError(res.error || '解析失败');
      }
    } catch {
      setError('请求失败，请确认后端服务已启动');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="manual-parse">
      <textarea
        className="input-box"
        placeholder="在此粘贴消息（自动识别 base64 / hex）…"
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
            输入格式：<span className="result-mode">{result.inputFormat}</span>
            ，解析模式：<span className="result-mode">{result.mode}</span>
            ，共 {result.messages.length} 条消息
          </div>
          <pre className="result-json">{JSON.stringify(result.messages, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}
