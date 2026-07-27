// 卸载 Windows 服务，需在【管理员权限】的终端运行
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodeWindows from 'node-windows';

const { Service } = nodeWindows;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// name 与 script 必须和安装时一致，否则找不到对应服务
const svc = new Service({
  name: 'SignalR Parser',
  script: path.join(root, 'server', 'dist', 'server.js'),
});

svc.on('uninstall', () => {
  console.log('✓ 服务已卸载');
});

svc.on('doesnotexist', () => {
  console.log('! 服务不存在，无需卸载');
});

svc.uninstall();
