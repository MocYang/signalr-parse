// 一条命令发布扩展：构建 → 打包 → 打 tag → 发 GitHub Release。
//
// 版本号只有一个源：extension/package.json。要发新版就改它，别的地方都是从它派生的。
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extDir = resolve(root, 'extension');
const distDir = resolve(extDir, 'dist');
const releaseDir = resolve(extDir, 'release');

const die = (msg) => {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
};

const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit' });
const capture = (cmd, cwd = root) => execSync(cmd, { cwd, encoding: 'utf8' }).trim();

// —— 1. 发布前的检查，一条不过就别往下走 ——

/**
 * 找到可用的 gh。
 *
 * 不能只认 PATH：winget 刚装完时，新 PATH 只会广播给之后启动的顶层进程，
 * 而 VSCode 之类往往继承的是旧环境块——命令行里能跑，编辑器终端里却说找不到。
 * 所以 PATH 之外再兜几个固定安装位置。
 */
function resolveGh() {
  const candidates = [
    'gh',
    'C:\\Program Files\\GitHub CLI\\gh.exe',
    'C:\\Program Files (x86)\\GitHub CLI\\gh.exe',
    process.env.LOCALAPPDATA && resolve(process.env.LOCALAPPDATA, 'Programs/GitHub CLI/gh.exe'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' });
      return candidate;
    } catch {
      /* 试下一个 */
    }
  }
  return null;
}

const gh = resolveGh();
if (!gh) {
  die('没找到 gh。先装：winget install --id GitHub.cli，然后 gh auth login');
}

try {
  execFileSync(gh, ['auth', 'status'], { stdio: 'ignore' });
} catch {
  die('gh 尚未登录。执行：gh auth login');
}

// 工作区必须干净：否则发出去的 tag 指向的代码和你手上的对不上
if (capture('git status --porcelain')) {
  die('工作区有未提交的改动，先提交或暂存再发布');
}

const pkg = JSON.parse(readFileSync(resolve(extDir, 'package.json'), 'utf8'));
const { version } = pkg;
if (!version) die('extension/package.json 里没有 version');

const tag = `v${version}`;
if (capture('git tag --list ' + tag)) {
  die(`tag ${tag} 已存在。要发新版就先改 extension/package.json 的 version`);
}

const branch = capture('git rev-parse --abbrev-ref HEAD');
console.log(`\n准备发布 ${tag}（分支 ${branch}）\n`);

// —— 2. 构建 ——

console.log('→ 构建扩展');
// 正式发布使用已提交、即将打 tag 的版本，不走开发构建的自动递增。
run('npm run icons && npm run typecheck && node scripts/build.mjs', extDir);

if (!existsSync(resolve(distDir, 'manifest.json'))) {
  die('构建产物里没有 manifest.json，构建可能失败了');
}

// 装出来的版本号必须和 tag 对得上，否则用户装完看到的版本是错的
const built = JSON.parse(readFileSync(resolve(distDir, 'manifest.json'), 'utf8'));
if (built.version !== version) {
  die(`manifest 版本 ${built.version} 与 package.json ${version} 不一致`);
}

// —— 3. 打包 ——
//
// Node 没有内置 zip。这个项目本来就是 Windows 专用（node-windows / PowerShell 脚本），
// 直接用系统自带的 Compress-Archive，省掉一个依赖。
// 用 dist\* 而不是 dist：zip 里 manifest.json 要在根，解压出来才能直接被 Chrome 加载。

mkdirSync(releaseDir, { recursive: true });
const zipPath = resolve(releaseDir, `signalr-parser-extension-${version}.zip`);
rmSync(zipPath, { force: true });

console.log('→ 打包 zip');
execFileSync(
  'powershell',
  [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${distDir}\\*' -DestinationPath '${zipPath}' -Force`,
  ],
  { stdio: 'inherit' }
);

if (!existsSync(zipPath)) die('打包失败，没有生成 zip');

// —— 4. 打 tag 并推送 ——

console.log('→ 打 tag 并推送');
run(`git tag -a ${tag} -m "release ${tag}"`);
try {
  run(`git push origin ${tag}`);
} catch {
  // 推失败就把本地 tag 删掉，避免下次因「tag 已存在」卡住
  run(`git tag -d ${tag}`);
  die('tag 推送失败，已回滚本地 tag');
}

// —— 5. 发 Release ——

const notes = `SignalR 消息监听扩展 ${tag}

## 安装

1. 下载下方的 zip 并解压
2. Chrome 打开 \`chrome://extensions\`
3. 开启右上角「开发者模式」
4. 点「加载已解压的扩展程序」，选择解压出来的目录

需要 Chrome 111 以上。全程本地运行，无需后端服务，不产生任何对外网络请求。

## 用法

打开有 SignalR 的页面，点扩展图标，右上角浮出面板，即可看到当前页面 WebSocket 上真实流动的消息。
面板可拖动、缩放、折叠，不影响页面布局。

详见 [extension/README.md](https://github.com/MocYang/signalr-parse/blob/${tag}/extension/README.md)。
`;

console.log('→ 创建 GitHub Release');
execFileSync(
  gh,
  ['release', 'create', tag, zipPath, '--title', `${tag} SignalR 消息监听扩展`, '--notes', notes],
  { cwd: root, stdio: 'inherit' }
);

console.log(`\n✓ 发布完成 ${tag}`);
console.log(`  ${zipPath}`);
