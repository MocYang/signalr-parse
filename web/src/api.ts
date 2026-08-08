// 后端 /api/parse 的返回结构与调用封装，手动解析和实时监听两个 Tab 共用

export interface ParseSuccess {
  ok: true;
  mode: 'signalr' | 'raw-msgpack';
  inputFormat: 'base64' | 'hex';
  messages: unknown[];
}
export interface ParseFailure {
  ok: false;
  code?: string;
  error: string;
}
export type ParseResponse = ParseSuccess | ParseFailure;

// 把 base64 消息发给后端解析
export async function parseBase64(data: string): Promise<ParseResponse> {
  const resp = await fetch('/api/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
  return resp.json();
}
