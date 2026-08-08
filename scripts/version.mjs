// 递增扩展版本号：node scripts/version.mjs patch|minor|major
//
// 版本号只有 extension/package.json 一个源（manifest 构建时从它注入），
// 所以这里只动这一个文件，改完顺手提交——release 要求工作区干净。
// tag 不在这里打，交给 npm run release，避免两处都碰 tag。
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = resolve(root, 'extension/package.json');

const die = (msg) => {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
};

const capture = (cmd) => execSync(cmd, { cwd: root, encoding: 'utf8' }).trim();

const type = process.argv[2];
if (!['patch', 'minor', 'major'].includes(type)) {
  die('用法：node scripts/version.mjs patch|minor|major');
}

const raw = readFileSync(pkgPath, 'utf8');
const pkg = JSON.parse(raw);

// Chrome 的 manifest 只认点分数字，所以这里不支持 1.2.0-beta 这类预发布号
const parts = String(pkg.version ?? '').split('.');
if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) {
  die(`当前版本号 "${pkg.version}" 不是 x.y.z 格式，先手动改好`);
}

let [major, minor, patch] = parts.map(Number);
if (type === 'major') [major, minor, patch] = [major + 1, 0, 0];
else if (type === 'minor') [minor, patch] = [minor + 1, 0];
else patch += 1;

const next = `${major}.${minor}.${patch}`;
const tag = `v${next}`;

if (capture(`git tag --list ${tag}`)) {
  die(`tag ${tag} 已存在，换一个递增级别或手动指定版本号`);
}

pkg.version = next;
// 保留原文件的缩进风格（两空格）与结尾换行，diff 才干净
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

const message = `chore(extension): 版本号 ${parts.join('.')} → ${next}`;
execFileSync('git', ['add', pkgPath], { cwd: root, stdio: 'inherit' });
execFileSync('git', ['commit', '-m', message], { cwd: root, stdio: 'inherit' });

console.log(`\n✓ ${parts.join('.')} → ${next}`);
console.log(`  接着执行 npm run release 就会构建并发布 ${tag}\n`);
