import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// dev 期把 /api 转发到后端，避免 CORS
export default defineConfig({
  plugins: [react()],
  server: {
    port: 51730,
    proxy: {
      '/api': 'http://localhost:53000',
    },
  },
});
