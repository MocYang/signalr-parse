---
name: del-node
description: 递归删除 craft.js 序列化文件（deviceModel 等）中的节点 - 给定文件路径和 key，自动从父节点 nodes 数组移除引用、删除该 key 对象及其 nodes/linkedNodes 全部子孙对象块，并自检无残留 + 语法校验。触发词 "删节点"、"删除节点"、"del-node"。
---

# del-node - craft.js 节点递归删除

## 参数

用户提供两样东西即可：

1. **文件路径** — craft.js 序列化的 JS 文件（如 `packages/web/src/pages/system/components/autoScience/deviceModel/chiller.js`）
2. **一个或多个 key** — 要删除的节点 id（如 `Jl9iRbQ6xb`），支持一次传多个

## 执行步骤

1. 运行脚本（自动完成递归收集、删块、清引用、自检）：

   ```
   node .claude/skills/del-node/scripts/remove-node.js <文件路径> <key1> [key2 ...]
   ```

   脚本会做：
   - 从其父节点的 `nodes` 数组中移除该 key 的字符串引用
   - 删除该 key 的整个定义块
   - 沿 `nodes` 数组和 `linkedNodes` 递归删除全部子孙节点的定义块
   - 自检全文无任何被删 key 的残留，有残留则**不写回**并报错

2. 语法校验：

   ```
   node --check <文件路径>
   ```

3. 向用户汇报：删了哪些节点（脚本会打印节点树 key 列表）、语法检查结果。

## 失败回退（脚本报错时）

脚本报"找不到定义块"或"残留"时，不要硬改脚本重试，回退手工流程：

1. `Grep` 该 key 在文件中的所有出现位置（定义块、父 nodes 数组、子节点 parent 字段）
2. `Read` 定义块，沿 `nodes` 数组逐层展开子孙 key，直到全部叶子
3. 用 `Edit` 逐块删除：先删父 nodes 数组里的引用，再删每个定义块（块从 `    "KEY": {` 到配对的 `    },` 整体删除）
4. 删完 `Grep` 验证所有 key 零残留，`node --check` 校验语法

## 注意

- 这类文件**不是纯 JSON**（props 里有 `source?.XXX.NAME` 表达式），不能 JSON.parse，脚本用的是字符串感知的括号平衡扫描
- 脚本写回前必过自检，失败不落盘，所以放心跑；但改动较大时建议提醒用户 git diff 确认
