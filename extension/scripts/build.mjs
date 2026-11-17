// 四个入口全部走 esbuild，产出自包含 IIFE 单文件。
//
// 为什么不用 Vite：这些脚本没有一个是「网页」——注入脚本、内容脚本、后台 worker
// 都不支持 ESM import，面板也是靠 chrome.scripting 注入进页面的，同样要求 IIFE。
// rollup 的多入口不支持 iife 输出，而 esbuild 多入口各自独立打包，一次调用就够。
import { build } from 'esbuild';
import { cp, rm, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outdir = resolve(root, 'dist');
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));

const shared = {
  bundle: true,
  format: 'iife',
  // world: "MAIN" 的 content script 从 Chrome 111 起支持
  target: 'chrome111',
  minify: true,
  legalComments: 'none',
  outdir,
};

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });

// 三个常驻脚本：零第三方依赖，体积必须小
await build({
  ...shared,
  entryPoints: {
    injected: resolve(root, 'src/injected.ts'),
    content: resolve(root, 'src/content.ts'),
    background: resolve(root, 'src/background.ts'),
  },
});

// 面板：含 React 与 msgpack，只在用户点图标时才注入
// CSS 用 text loader 读成字符串，注入进 shadow root，不落单独文件
await build({
  ...shared,
  entryPoints: { panel: resolve(root, 'src/panel.tsx') },
  jsx: 'automatic',
  loader: { '.css': 'text' },
  define: { __EXTENSION_VERSION__: JSON.stringify(pkg.version) },
});

await cp(resolve(root, 'public'), outdir, { recursive: true });

// 版本号以 package.json 为唯一源，构建时写进 manifest。
// public/manifest.json 里那个值只是占位，改它没用——两处硬编码迟早会漂。
const manifest = JSON.parse(await readFile(resolve(outdir, 'manifest.json'), 'utf8'));
manifest.version = pkg.version;
await writeFile(resolve(outdir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`✓ 构建完成 v${pkg.version}：injected / content / background / panel + manifest + icons`);
