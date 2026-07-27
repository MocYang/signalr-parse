// 把后端注册为 Windows 服务：开机自启、崩溃自动拉起
// 需在【管理员权限】的终端运行
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodeWindows from 'node-windows';

const { Service } = nodeWindows;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, 'server', 'dist', 'server.js');

if (!existsSync(entry)) {
  console.error('✗ 未找到后端构建产物，请先在项目根目录运行：pnpm run build');
  process.exit(1);
}

const svc = new Service({
  name: 'SignalR Parser',
  description: 'SignalR MessagePack 二进制消息解析工具',
  script: entry,
  // 服务运行时的端口，改这里后需重新安装服务才生效
  env: [{ name: 'PORT', value: process.env.PORT || '53000' }],
});

svc.on('install', () => {
  console.log('✓ 服务已安装，正在启动…');
  svc.start();
});

svc.on('alreadyinstalled', () => {
  console.log('! 服务已存在。如需更新配置，请先运行：pnpm run service:uninstall');
});

svc.on('start', () => {
  console.log(`✓ 服务已启动: http://localhost:${process.env.PORT || 53000}`);
});

svc.on('error', (err) => {
  console.error('✗ 服务出错:', err);
});

svc.install();
