# extension-packaging Specification

## Purpose
TBD - created by archiving change add-chrome-extension. Update Purpose after archive.
## Requirements
### Requirement: 独立目录与独立构建

扩展 SHALL 存放于仓库中一个独立目录，拥有自己的依赖与构建脚本，MUST NOT 修改现有 `web/` 与 `server/` 的代码或构建流程。

#### Scenario: 构建扩展

- **WHEN** 在扩展目录执行构建命令
- **THEN** 构建 MUST 输出一个可直接装载的扩展产物目录，包含 manifest、后台脚本、注入脚本、内容脚本与面板脚本

#### Scenario: 现有工程不受影响

- **WHEN** 扩展被加入仓库后
- **THEN** 现有 `web/` 与 `server/` 的构建与运行 MUST 保持原样可用

### Requirement: 离线加载安装

扩展 SHALL 支持通过 Chrome 的「加载已解压的扩展程序」方式离线安装，MUST NOT 依赖应用商店或任何联网步骤。

#### Scenario: 本地装载

- **WHEN** 用户在 `chrome://extensions` 开启开发者模式并选择构建产物目录
- **THEN** 扩展 MUST 安装成功且无 manifest 报错，图标出现在工具栏

#### Scenario: 安装说明

- **WHEN** 用户查阅扩展目录的说明文档
- **THEN** 文档 MUST 包含构建命令、装载步骤与所需权限的用途说明

### Requirement: 最小权限声明

扩展 SHALL 采用 Manifest V3，并只声明实现功能所必需的权限，每项权限的用途 MUST 在说明文档中写明。

#### Scenario: 权限可解释

- **WHEN** 审阅 manifest 中声明的权限
- **THEN** 每一项 MUST 对应一个已在规格中定义的功能，不得存在无用途的冗余权限

#### Scenario: 常驻注入保持轻量

- **WHEN** 用户访问任意页面但未打开面板
- **THEN** 被注入页面的脚本 MUST 只有采集与桥接所需的部分；含 UI 框架与解码库的面板 MUST NOT 常驻注入

#### Scenario: 无远程代码

- **WHEN** 扩展运行
- **THEN** 全部脚本与依赖 MUST 随扩展本地打包，MUST NOT 从远程加载任何代码

