import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// 从 package.json 读版本号
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

// 构建时刻的本地时间，格式 YYYY-MM-DD HH:mm:ss
const now = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const buildTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

// dev 期把 /api 转发到后端，避免 CORS
export default defineConfig({
  plugins: [react()],
  // 注入为编译期常量，供页面展示版本信息
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(buildTime),
  },
  server: {
    port: 51730,
    proxy: {
      '/api': 'http://localhost:53000',
    },
  },
});
