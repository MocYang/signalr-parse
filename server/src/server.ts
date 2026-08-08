import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseMessage, ParseError } from './parser.js';

const app = express();
const PORT = Number(process.env.PORT) || 53000;

// 前端构建产物目录。开发时跑 src/、生产时跑 dist/，两种情况上一级都是 server/
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(currentDir, '../public');
const INDEX_FILE = path.join(PUBLIC_DIR, 'index.html');

app.use(express.json({ limit: '2mb' }));

// 解析接口：POST /api/parse  body: { data: string(base64) }
app.post('/api/parse', (req, res) => {
  const data = req.body?.data;

  if (typeof data !== 'string') {
    return res.status(400).json({ ok: false, error: '请求体缺少字符串字段 data' });
  }

  try {
    const result = parseMessage(data);
    return res.json({ ok: true, mode: result.mode, inputFormat: result.inputFormat, messages: result.messages });
  } catch (err) {
    if (err instanceof ParseError) {
      // 空输入 / 非法 base64 归为 400，解析失败归为 422
      const status = err.code === 'PARSE_FAILED' ? 422 : 400;
      return res.status(status).json({ ok: false, code: err.code, error: err.message });
    }
    // 兜底：非预期错误
    return res.status(500).json({ ok: false, error: '服务器内部错误' });
  }
});

// 托管前端构建产物（必须在 API 路由之后，否则通配路由会吞掉接口请求）
app.use(express.static(PUBLIC_DIR));

// SPA fallback：非 API 的路径一律回首页
app.get('*', (_req, res) => {
  if (!existsSync(INDEX_FILE)) {
    return res.status(404).send('前端尚未构建，请在项目根目录运行：pnpm run build');
  }
  res.sendFile(INDEX_FILE);
});

app.listen(PORT, () => {
  console.log(`SignalR 解析服务已启动: http://localhost:${PORT}`);
});
