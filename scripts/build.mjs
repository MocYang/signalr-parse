// 一键构建：前端 → 拷贝静态文件到 server/public → 编译后端
import { execSync } from 'node:child_process';
import { rm, cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDist = path.join(root, 'web', 'dist');
const serverPublic = path.join(root, 'server', 'public');

// 在指定目录执行命令，输出直接透传到当前终端
function run(cmd, cwd) {
  console.log(`\n> ${cmd}  (${path.relative(root, cwd) || '.'})`);
  execSync(cmd, { cwd, stdio: 'inherit', shell: true });
}

console.log('[1/3] 构建前端…');
run('pnpm run build', path.join(root, 'web'));

console.log('\n[2/3] 拷贝前端产物到 server/public…');
await rm(serverPublic, { recursive: true, force: true }); // 先清掉旧产物，避免残留文件
await cp(webDist, serverPublic, { recursive: true });
console.log(`已拷贝: ${path.relative(root, webDist)} → ${path.relative(root, serverPublic)}`);

console.log('\n[3/3] 编译后端…');
run('pnpm run build', path.join(root, 'server'));

console.log('\n✓ 构建完成。启动：pnpm run start');
