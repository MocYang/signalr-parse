// 本地交付入口：递增版本 → 构建 → 打包，不创建提交、tag 或发布。
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extDir = resolve(root, 'extension');
const distDir = resolve(extDir, 'dist');
const releaseDir = resolve(extDir, 'release');

// npm 同时更新 package.json 与 package-lock.json；本地打包不隐式提交代码。
execSync('npm version patch --no-git-tag-version', { cwd: extDir, stdio: 'inherit' });
execSync('npm run build', { cwd: extDir, stdio: 'inherit' });

const { version } = JSON.parse(readFileSync(resolve(extDir, 'package.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(resolve(distDir, 'manifest.json'), 'utf8'));
if (manifest.version !== version) throw new Error('构建产物与源码版本不一致');

mkdirSync(releaseDir, { recursive: true });
const zipPath = resolve(releaseDir, `signalr-parser-extension-${version}.zip`);
if (existsSync(zipPath)) throw new Error(`安装包已存在，不覆盖：${zipPath}`);

// ZIP 根目录直接放 manifest.json；路径中的单引号按 PowerShell 规则转义。
const quote = (value) => `'${value.replaceAll("'", "''")}'`;
execFileSync('powershell', [
  '-NoProfile', '-Command',
  `$ErrorActionPreference = 'Stop'; Compress-Archive -Path ${quote(`${distDir}/*`)} -DestinationPath ${quote(zipPath)}`,
], { stdio: 'inherit' });

if (!existsSync(zipPath)) throw new Error('没有生成安装包');
console.log(`\n✓ 已打包 v${version}\n  ${zipPath}`);
console.log('更新时覆盖原安装目录，重新加载扩展，再刷新业务页面。');
