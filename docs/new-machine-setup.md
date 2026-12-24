# 新机器四仓库复现指南

目标是让开发机只保留四个 Git 仓库和本地被忽略的凭据文件。`.deploy/`、
虚拟环境、`node_modules`、构建产物和操作令牌都由脚本重建，不需要从旧机器复制。

## 1. 基础工具

- PowerShell 7、Git。
- Node.js 20.19+（推荐 22 LTS）与 npm。
- 64 位 Python 3.11+。
- JDK 17、Maven 3.9+。
- 本地 v2rayN HTTP 代理默认监听 `127.0.0.1:20808`。

四个仓库必须放在同一父目录，并保留下面的目录名。父目录不强制是
`D:\codes`：

```text
<codes-root>/
├── ai-blog/                  main
├── ai-quantitative-trading/  main
├── crossborder-trend-report/ main
└── enterprise-ai-cockpit/    main
```

四个仓库都从默认的 `main` 分支运行。
停车和 Games 为可选独立仓库，不扩展上述四仓库 bootstrap 的构建 / 部署范围。

## 2. 克隆与同步

先克隆博客，然后可由统一脚本克隆其余仓库：

```powershell
Set-Location D:\codes
git -c http.proxy=http://127.0.0.1:20808 clone `
  https://github.com/caibinice/ai-blog.git ai-blog

pwsh -File .\ai-blog\scripts\bootstrap-workspace.ps1 `
  -CodesRoot D:\codes -CloneMissing -Sync -SkipCredentialValidation
```

也可以手工 clone；量化项目要显式使用：

```powershell
git clone --branch main --single-branch `
  https://github.com/caibinice/ai-quantitative-trading.git ai-quantitative-trading
```

## 3. 凭据放置与优先级规则

凭据解析遵循以下固定规则：

1. **日常维护以各项目自己的 `credentials.txt` 为准**：
   - `ai-quantitative-trading/credentials.txt`、`crossborder-trend-report/credentials.txt`、
     `enterprise-ai-cockpit/credentials.txt` 存在时，各项目独立发布、全量发布、
     `bootstrap-workspace.ps1` 校验及 `github-push.ps1` 都优先使用对应项目自己的
     `credentials.txt`（无需加项目前缀）。
2. **博客根目录 `ai-blog/credentials.txt` 优先管理博客自身，其他项目缺少本地文件时再回退覆盖**：
   - 博客自身的 GitHub/SSH、本地翻译 DeepSeek API 和跨项目统一操作口令
     `[platform.action]` 放在 `<codes-root>/ai-blog/credentials.txt`。
   - 只有当某个兄弟项目根目录**不存在**自己的 `credentials.txt`（例如新机器快速复现、
     或者 `3dSmartParking` 这类轻量项目）时，脚本才会回退读取
     `ai-blog/credentials.txt` 中的对应段（`quant.*`、`crossborder.*`、`cockpit.*`
     或公共段）。
3. **Games 独立**：`games` 仓库只读取 `games/credentials/config.ini`，不参与上述回退。

新机器快速起步时，至少复制一份 `<codes-root>/ai-blog/credentials.txt` 即可跑通四仓库
（若后续按项目分别维护，再把各项目自己的 `credentials.txt` 放到对应仓库根目录即可，
会自动优先生效）。完整脱敏结构见 `credentials.example.txt`，核心段包括：

- `[github]`：GitHub token。
- `[remote.ssh]`：生产服务器连接。
- `[platform.action]`：三项目网页敏感操作的统一口令。
- `quant.*`、`crossborder.*`、`cockpit.*`：作为兄弟项目无本地 `credentials.txt`
  时的数据库、模型和数据源回退配置。

凭据就位后执行一次完整校验与依赖安装：

```powershell
pwsh -File .\ai-blog\scripts\bootstrap-workspace.ps1 `
  -CodesRoot D:\codes -Sync -InstallDependencies
```

脚本会逐项目提示使用的是 `local` 还是 `shared-fallback`，只输出段和键是否齐全，
不输出任何值。真实凭据、`.deploy/` 和各类 coding-agent 目录均被 `.gitignore` 排除。

## 4. 构建与发布

统一发布入口：

```powershell
Set-Location D:\codes\ai-blog
pwsh -File scripts\deploy.ps1
```

只验证与发布完全相同的四仓库本地构建链、不连接服务器时使用：

```powershell
pwsh -File scripts\deploy.ps1 -BuildOnly
```

第一次发布会使用 `[platform.action] password` 生成本机忽略的签名密钥；
换机器后重新生成会让旧浏览器的短期会话失效，但不会改变操作密码和数据。
服务器环境文件会随发布重新下发，因此不需要复制旧机器的 `.deploy/`。

各项目日常独立发布入口：

```powershell
# 仅博客静态站（含 protected-media）
pwsh -File D:\codes\ai-blog\scripts\deploy-blog.ps1

# 仅量化项目（同时承载博客登录、受保护媒体与 AI 动态接口）
pwsh -File D:\codes\ai-quantitative-trading\scripts\deploy.ps1

# 仅跨境趋势报告
pwsh -File D:\codes\crossborder-trend-report\scripts\deploy.ps1

# 仅企业智能座舱
pwsh -File D:\codes\enterprise-ai-cockpit\scripts\deploy.ps1
```

## 5. 统一提交与推送

共享脚本优先读取目标项目本地 `credentials.txt` 的 `[github] token`，项目无本地
文件（或未配置 `[github]`）时回退读取 `ai-blog/credentials.txt`（`games` 仍只读
`games/credentials/config.ini`）。脚本只为单次 Git 命令设置代理和 Authorization
header，不把 token 写进 remote URL 或 Git 配置。必须明确列出要提交的文件，避免把
其他 agent 或个人文件混入提交：

```powershell
& D:\codes\ai-blog\scripts\github-push.ps1 `
  -Project cockpit `
  -Message 'docs: clarify reproducible workspace setup' `
  -Files @('README.md', 'docs/production-deployment.md')
```

`-Project` 可选 `blog`、`quant`、`crossborder`、`cockpit`、`parking`、`games`。
脚本会检查固定分支、先 fetch 并拒绝覆盖远端新提交；仅推送已有本地提交时使用
`-PushOnly`，只检查认证和同步状态时使用 `-ValidateOnly`。
提交作者默认使用公开的 `caibinice` 和 GitHub noreply 地址，仅对当前脚本
进程生效；需要覆盖时在 `[github]` 增加 `user_name`、`user_email`，无需设置
新机器的全局 Git 配置。

## 6. 迁移验收清单

```powershell
# 四仓库、固定分支、工具与凭据（按“项目本地优先、博客回退”校验）
pwsh -File D:\codes\ai-blog\scripts\bootstrap-workspace.ps1

# GitHub token/代理链路（不会提交或推送）
pwsh -File D:\codes\ai-blog\scripts\github-push.ps1 `
  -Project blog -ValidateOnly

# 各项目质量门禁
pwsh -File D:\codes\ai-quantitative-trading\scripts\check.ps1
npm --prefix D:\codes\ai-blog run build
mvn -f D:\codes\crossborder-trend-report\backend\pom.xml test
mvn -f D:\codes\enterprise-ai-cockpit\backend\pom.xml test
```

## 7. 可选 Games 仓库：多个独立 H5 游戏

游戏仓库不依赖上述四仓库的凭据 / Python 环境。与博客放在同一父目录时，
发布会同步博客已有的游戏 Nginx 镜像；单独克隆也可发布。

```powershell
Set-Location E:\codes
git clone https://github.com/caibinice/games.git games
Set-Location games
npm ci
python -m venv .venv
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item credentials\config.example.ini credentials\config.ini
# 填写本机 [github] / [remote.ssh]，或安全复制旧机器的这一份私有文件
pwsh -File scripts\deploy.ps1 -BuildOnly
npm run dev
# 完整检查、构建、打包并发布全部游戏到 /opt/games/www
pwsh -File scripts\deploy.ps1
# 单个更新会继承并保留其他游戏
pwsh -File scripts\deploy.ps1 -Games goose
# 多个游戏一次切换
pwsh -File scripts\deploy.ps1 -Games 'pindou,goose'
```

公网入口：[游戏大厅](https://caibinice.com/games/)、[拼豆](https://caibinice.com/games/pindou/)、
[抓大鹅 3D](https://caibinice.com/games/goose/) 等。原拼豆地址和 Cookie 保持不变。
GitHub 仅保存 `credentials/config.example.ini`，实际配置、`.venv`、`.deploy` 和 `dist` 均被忽略。
博客全量发布不含游戏产物，但共享 `ai-platform-routes.conf` 必须保留
`begin-games-static-app` 块，镜像为 `deploy/nginx/games.conf`。旧 `/opt/pindou` 保留为迁移回滚来源。
独立推送可用 games 的 `scripts/github-push.py`，也可使用博客
`scripts/github-push.ps1 -Project games`；详细过程见
[Games 部署手册](https://github.com/caibinice/games/blob/main/docs/deployment.md)。
