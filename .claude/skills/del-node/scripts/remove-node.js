/**
 * 递归删除 craft.js 序列化节点树中的节点
 *
 * 用法: node remove-node.js <文件路径> <key1> [key2 ...]
 *
 * 做的事:
 *   1. 找到每个 key 的顶层定义块 `"KEY": { ... }`（括号平衡扫描，跳过字符串字面量）
 *   2. 从块内的 nodes 数组 + linkedNodes 递归收集全部子孙 key
 *   3. 删除所有收集到的块
 *   4. 清除残留引用（parent 的 nodes 数组里的 "KEY"、linkedNodes 里的 "name": "KEY"）
 *   5. 自检: 全文不应再出现任何被删 key，否则报错退出
 *
 * 注意: 这类文件不是纯 JSON（props 里有 source?.XXX.NAME 表达式），
 *       所以不能 JSON.parse，只能做文本级的结构化处理。
 */
const fs = require('fs');

const [file, ...keys] = process.argv.slice(2);
if (!file || keys.length === 0) {
  console.error('用法: node remove-node.js <文件路径> <key1> [key2 ...]');
  process.exit(1);
}

let src = fs.readFileSync(file, 'utf8');

/**
 * 找到 `"KEY": { ... }` 定义块的起止位置（含行首缩进、尾逗号、换行）
 * 用字符串感知的括号平衡扫描，避免被 props 里字符串值中的 { } 干扰
 */
function findBlock(text, key) {
  const marker = `"${key}": {`;
  const idx = text.indexOf(marker);
  if (idx === -1) return null;

  const lineStart = text.lastIndexOf('\n', idx) + 1;

  let i = idx + marker.length - 1; // 指向起始 {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) break;
    }
  }
  if (depth !== 0) return null; // 括号不平衡，文件有问题

  let end = i + 1;
  if (text[end] === ',') end++;
  if (text[end] === '\r') end++;
  if (text[end] === '\n') end++;
  return { start: lineStart, end, text: text.slice(lineStart, end) };
}

/**
 * 从一个节点块文本里提取子节点 key（nodes 数组 + linkedNodes 的值）
 * 提取结果后续会验证"存在对应定义块"才删，防止误伤 props 里的同名字段
 */
function childKeys(blockText) {
  const kids = [];
  const nodesRe = /"nodes":\s*\[([^\]]*)\]/g;
  let m;
  while ((m = nodesRe.exec(blockText)) !== null) {
    const items = m[1].match(/"([^"]+)"/g) || [];
    items.forEach((s) => kids.push(s.slice(1, -1)));
  }
  const linkedRe = /"linkedNodes":\s*\{([^}]*)\}/g;
  while ((m = linkedRe.exec(blockText)) !== null) {
    const pairs = m[1].match(/:\s*"([^"]+)"/g) || [];
    pairs.forEach((s) => kids.push(s.match(/"([^"]+)"/)[1]));
  }
  return kids;
}

// ---- 1. BFS 递归收集要删除的全部 key ----
const toDelete = new Set();
const queue = [...keys];
while (queue.length) {
  const k = queue.shift();
  if (toDelete.has(k)) continue;
  const block = findBlock(src, k);
  if (!block) {
    // 用户直接指定的 key 找不到定义 = 参数错误，直接失败；子孙找不到只警告
    if (keys.includes(k)) {
      console.error(`错误: 找不到节点 "${k}" 的定义块，请检查 key 是否正确`);
      process.exit(1);
    }
    console.warn(`警告: 子节点 "${k}" 无定义块，跳过（可能是 props 里的普通字符串）`);
    continue;
  }
  toDelete.add(k);
  queue.push(...childKeys(block.text));
}

// ---- 2. 删除所有定义块（每次重新定位，因为删除后偏移会变）----
for (const k of toDelete) {
  const block = findBlock(src, k);
  if (block) src = src.slice(0, block.start) + src.slice(block.end);
}

// ---- 3. 清除残留引用 ----
// 被删块内部的 parent/nodes 引用已随块消失，剩余引用只可能在:
//   a. 未删父节点的 linkedNodes 里: "name": "KEY"  → 删整个键值对
//   b. 未删父节点的 nodes 数组里:   "KEY"          → 按位置处理逗号
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const k of toDelete) {
  const e = escRe(k);
  src = src
    .replace(new RegExp(`"[^"\\n]+":\\s*"${e}",?\\s*`, 'g'), '') // linkedNodes 键值对
    .replace(new RegExp(`"${e}",\\s*`, 'g'), '') // 数组开头/中间
    .replace(new RegExp(`,\\s*"${e}"`, 'g'), '') // 数组末尾
    .replace(new RegExp(`"${e}"`, 'g'), ''); // 数组唯一元素 → []
}

// ---- 4. 自检: 不允许有任何残留 ----
const leftovers = [...toDelete].filter((k) => src.includes(`"${k}"`) || src.includes(k));
if (leftovers.length) {
  console.error(`错误: 以下 key 清理后仍有残留，未写回文件: ${leftovers.join(', ')}`);
  process.exit(1);
}

fs.writeFileSync(file, src);
console.log(`完成: 共删除 ${toDelete.size} 个节点对象并清除全部引用`);
console.log([...toDelete].map((k) => `  - ${k}`).join('\n'));
