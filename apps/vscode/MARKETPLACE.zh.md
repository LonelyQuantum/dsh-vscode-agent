# DSH Agent — 社区预览

[English](MARKETPLACE.md) | 中文

在 VS Code 右侧边栏与 coding agent（编程智能体）对话，附加编辑器选中文字和 Problems，并检查文件改动。此社区扩展基于 DeepSeek Harness；它不是 DeepSeek 或 OpenAI 的官方产品，与这两家公司均无隶属关系。

## 环境要求与安装

此预览面向 Windows x64、桌面版 VS Code 1.106 及以上版本，以及外部 Node `^24.22.3 || >=26.13.1`。不支持 Remote SSH/WSL、虚拟文件夹和多根工作区。模型提供方可能收取 API 使用费用。

通过 **Extensions: Install from VSIX** 安装 Windows VSIX，打开一个受信任的本地文件夹，再运行 **DSH: Open Agent**。若 VS Code 保存的位置导致 DSH 出现在左侧，请使用 **Move View → Secondary Side Bar**。如果编辑器的 PATH 中没有 Node，请将 `dsh.nodePath` 设置为兼容 Node 可执行文件的绝对路径。

## 配置提供方

默认使用共享模式。此扩展或匹配的新版 Desktop 均可启动后端，无需让 Desktop 保持运行。要复用已有密钥、API 地址、模型及对话，请运行 **DSH: Connect Shared Desktop Backend**，选择与 Desktop 相同的 Harness home。两个应用必须使用相同的 DSH 版本。未发送的草稿不会共享。

对于空的共享 home，运行 **DSH: Configure API → 配置共享提供方**。选择提供方、API 地址和模型，在原生密码输入框中输入密钥，然后确认保存。保存使用共享后台的凭据存储，不写工作区设置，也不发送模型请求。替换密钥时留空会保留已有密钥。出现提示时重新连接，使新会话使用所选模型；已有会话保留原选择。提供方 API 失败会在对话中显示，可通过配置 API 修正。独立的私有选项使用 SecretStorage 和隔离历史。

不要将密钥粘贴到聊天、源文件或问题报告中。[隐私与数据处理说明](PRIVACY.zh.md)介绍了本地存储、模型请求和反馈授权的上传行为。

## 使用对话

初始列表显示当前工作区的对话；如果当前工作区没有对话，则显示全部对话。在底部输入框发送消息即可开始对话。左上角返回按钮会回到列表，不会停止任务。加号菜单用于添加文件和图片，上下文按钮用于附加选中文字及 Problems。

工具权限约束模型操作；授权前请检查审批提示和文件差异。受信任的 agent 可依据所选权限读取文件、执行命令及修改工作区。仅启用你信任的插件。后端崩溃后请使用 **DSH: Restart Runtime**；扩展不会自动重发消息。

Windows 默认开启自动电脑操作。首次选择应用时，点击“知道了”只会关闭介绍。请单独审核应用访问请求。要关闭此功能，可在共享同一主目录的桌面版中打开“插件 → 内置插件配置 → 自动电脑操作”。

## 预览限制与支持

VSIX 包含 Node Host、客户端资源、Office 转换工具及打包的 Office 技能。VS Code 独立启动后台时，Office 编写使用用户 Python 环境；匹配版本的 Desktop 可提供内置 Python 依赖。运行扩展需要安装兼容的外部 Node。此版本是社区预览，不是安全认证，也不保证任意插件都安全。

Auto 审查属于默认禁用的实验功能。偶发的审查器移除超时尚未查明原因；需要可预测的审批决策时请使用人工审批。跨客户端同时提交相互冲突的审批决策尚未完成人工验收。

请向[社区问题跟踪器](https://github.com/LonelyQuantum/dsh-vscode-agent/issues)报告可复现的问题，附上版本和脱敏后的复现步骤；移除密钥、账户令牌、本机 home 路径、对话内容和私有文件。请按[安全策略](SECURITY.zh.md)私密报告漏洞。另见[更新记录](CHANGELOG.zh.md)、[开发者说明](README.zh.md)和[发布清单](RELEASING.zh.md)。
