---
name: commit
description: 智能生成规范化 git 提交 - 分析改动、按 type(scope):中文描述 生成 commit message、走 pre-commit hook 格式化新代码；hook 失败时区分"本次新错"与"旧文件存量错"分别处理。触发词 "提交"、"提交代码"、"commit"、"帮我提交"。
allowed-tools: Bash(*), Read(*), Grep(*), AskUserQuestion(*)
---

# 智能 git 提交（/提交）

把工作区改动按本项目的规范提交。**只管 commit，绝不 push**。

---

## 本项目的提交规范（实测约定，照着来）

- 格式：`type(scope): 中文描述`，描述用**中文**。
- `type` 取值：`feat`（新功能）/ `fix`（修 bug）/ `chore`（杂项/构建/配置）/ `refactor`（重构）/ `perf`（性能）/ `docs`（文档）/ `style`（纯样式格式）。
- `scope` = 改动主要落在哪个**包或模块**，从改动路径推断，例如： `pipeline`、`web.materials`、`monitor`、`editor`、`PipeLine`、`.claude` 等。改动很散、跨多模块时可省略 scope，直接 `fix: xxx`。
- **无 commitlint 强制校验**（没有 commit-msg hook），格式靠自觉，但务必遵守上面约定。
- 提交尾部**不加** AI 署名/Co-Authored-By（项目历史提交都没有，保持一致）。

> 参考最近真实提交：`feat(pipeline): 优化管道组件性能和动画效果`、 `fix:修复图表的问题`、`feat(.claude): 扩展技能权限并增强冒烟测试功能`。

---

## 关键事实（pre-commit hook 行为 —— 决定 --no-verify 怎么用）

- **`.husky/pre-commit` 跑 `lint-staged`**：对暂存的 `*.{js,jsx,ts,tsx}` 执行 `prettier --write` + `eslint --fix`，对 `*.{json,md,css,less}` 执行 `prettier --write`。
- `eslint --fix` 能自动修的（格式、缩进、`!=`→`!==` 之类）会**直接帮你改好并重新暂存**，这是好事，别跳过。
- **修不了的错会让 hook 失败**，常见：`no-undef`(变量未定义)、`no-dupe-keys`(对象重复 key)、 `Parsing error`(语法错)、`no-unreachable` 等。这些里：
  - 落在**本次新写/改的行** → 是真问题，**该修，不要绕**。
  - 落在**旧文件的存量代码**（你只是顺手碰了下、错早就在那）→ 历史遗留， `--no-verify` 绕过是合理的（这正是用户平时手动 `--no-verify` 的场景）。

---

## 执行步骤

### 1. 看清楚改了什么

```
git status --short
git diff --stat HEAD
```

- 没有任何改动 → 直接告诉用户"工作区干净，无可提交"，结束。
- 有改动 → 用 `git diff HEAD`（或对关键文件单看）理解**改动意图**，别只看文件名。
- **先看暂存区**：`git status --short` 左列有 `M/A/D` 的是已暂存（用户可能已手动选好范围）。
  - 若用户**已暂存了部分文件** → 默认**只提交暂存区那些**，不要再 `git add` 别的。
  - 若暂存区为空 → 进入第 1.5 步判断提交范围。

### 1.5 确定提交范围（关键：别无脑全量 add）

按用户意图决定 `add` 哪些文件，优先级从高到低：

1. **用户点名了**（"只提交 editor.js"、"提交冒烟相关的"）→ 只 `git add` 那些文件/目录。
2. **用户已手动暂存** → 用暂存区现状，`git commit` 不带 `-A`（见第 4 步）。
3. **用户说"全部提交"/"都交了"** → `git add -A`。
4. **没说、且改动可分成几件不相关的事** → **建议拆分提交**：
   - 用 `git status` 把改动按"逻辑主题"分组（如：A=冒烟相关、B=某功能、C=文档），列给用户看，问"要分成几个提交，还是一次性全提？"（用 AskUserQuestion）。
   - 用户选拆分 → 每组单独 `git add <该组文件>` + 单独 commit，逐个走第 3~5 步。
   - 用户选全提 → `git add -A` 一次提交。

> 拆分提交时，每次只 `git add` 该主题的文件，**绝不 `git add -A`** 把别的主题也带进去。

### 2. 推断 type 和 scope

- **type**：看改动性质——新增能力=`feat`，修问题=`fix`，构建/配置/依赖=`chore`，纯重构=`refactor`，性能=`perf`。拿不准 feat/fix 时看 diff 是"加东西"还是"改坏的"。
- **scope**：看改动文件集中在哪个包/目录。
  - 集中在一个包/模块 → 用它做 scope（如 `editor`、`web.materials`）。
  - 跨多个不相关模块 → 省略 scope。

### 3. 生成 commit message 并**给用户确认**

- 写成 `type(scope): 中文描述`，描述**说清楚做了什么**（不是"修改若干文件"这种废话）。
- 改动多时可写多行：首行概括，空行后用 `-` 列要点。
- **把 message 原文给用户看，等用户点头再提交**（用户 CLAUDE.md 强调"等我明确指令"）。
- 不确定 type/scope 时，用 AskUserQuestion 让用户选。

### 4. 提交（先走正常 hook）

按第 1.5 步定好的范围 add，**不要写死 `-A`**：

```
git add <按范围选定的文件>      # 用户点名/拆分 → 只 add 这些
# git add -A                    # 仅当用户明确"全部提交"时
# （用户已手动暂存 → 跳过 add，直接 commit）
git commit -m "type(scope): 描述"
```

- **第一次必须走 hook**（不带 --no-verify），让 prettier/eslint --fix 正常格式化本次新代码。
- ⚠️ **注意 hook 的连带影响**：`lint-staged` 只处理**已暂存**的文件，所以只 add 部分文件时，hook 也只会格式化/检查那部分，不会动你没暂存的改动——这正是部分提交想要的效果。
- 提交成功 → 报告结果（commit hash + message），**到此为止，不 push**。
- 若是拆分提交 → 回第 3 步处理下一组，直到所有该提交的组都提完。

### 5. hook 失败时：分析原因，分情况处理

hook 失败会输出 lint 报错。**先判断错在新代码还是存量代码**：

1. 拿到失败的文件:行号（从 eslint 输出里读）。
2. 对每个报错位置，对照 `git diff HEAD` 看**这一行是不是本次改动的行**：
   - **是本次改的行** → 真问题。把错报给用户，**建议修复，不要 --no-verify**。修完重新 `git add` 那个文件再 commit。
   - **是旧的存量行**（本次 diff 没碰它，错早就在）→ 历史遗留。
3. 判定结果给用户：
   - 全是存量错 → 说明"这些是旧代码的存量 lint 错，非本次引入"， **征得用户同意后**用 `--no-verify` 绕过：
     ```
     git commit -m "..." --no-verify
     ```
   - 含新错 → **先停下让用户修**，别急着绕。
   - 实在分不清 → 把 eslint 原始报错给用户看，让用户拍板。

> 原则：`--no-verify` **不是默认动作**，只在"确认是存量错 + 用户同意"时才用。绝不靠它无脑绕过本次引入的真问题。

---

## i18n 提醒（本项目强制规则，提交前扫一眼）

若本次改动**新增了 `t('中文')` 调用**，提醒用户：按 CLAUDE.md 要求该中文 key 需同步到 6 个语言文件（zh-CN/en-US/vi-VN/th-TH + locales 下 zh/en），**缺一不可**。提交前可 `git diff HEAD | grep "t('"` 粗查有没有新增 t() 调用，有就提示用户确认 i18n 已补齐。

---

## 红线

- **绝不自动 push**（用户没明确说 push 就只提交）。
- **绝不加 AI 署名**到 commit message。
- message 提交前**必须经用户确认**。
- `--no-verify` 仅用于"确认的存量错 + 用户同意"。
