# 同机部署与回滚

博客是 Vite SSG 静态产物，根路径公开；服务器不安装 Node 或 Maven（智能座舱
MCP 节点脚本按需使用服务器上的 `/usr/bin/node`）。
统一 Nginx 配置同时托管：

- `/`：博客（静态产物与 `protected-media`；`/api/blog/*` 由量化后端承接）。
- `/quant/`：AI 量化公开查看，采集、AI、回测和配置写操作使用后端短期令牌。
- `/crossBorderTrend/`：公开前台，采集使用操作令牌，管理区使用项目 JWT。
- `/smartCockpit/`：智能座舱公开查看，聊天、上传和报告等操作使用后端短期令牌；
  同时承接停车 Agent/视觉接口与游戏联机 WebSocket（`/smartCockpit/api/games/ws`）。
- `/smartParking/`：智慧停车独立静态前端；`/smartParking/mobile` 为精细横屏手机页面。
- `/games/`：多游戏合集独立静态前端，源码在 Games 仓库。

### 三维停车独立发布

新增仓库固定目录 `E:\codes\3dSmartParking`，本地无 `credentials.txt` 时回退读取博客
共享凭据，并使用量化项目的 `RemoteClient`：

```powershell
cd E:\codes\3dSmartParking
npm ci
npm run typecheck
npm test
npm run build
E:\codes\ai-quantitative-trading\.venv\Scripts\python.exe scripts\deploy.py
```

发布目录 `/opt/3d-smart-parking/releases/<timestamp>`，`www` 软链接指向当前 release。
首次发布在共享 Nginx 路由追加停车片段；博客本地的 `ai-platform-routes.conf` 也保留相同路由，后续统一部署不会覆盖丢失。
发布前备份共享 Nginx 片段，配置错误或 HTTP 自检失败时恢复原链接与配置。
HTML、模型短期缓存，带指纹 JS/CSS 长期缓存，预压缩文件由 `gzip_static` 提供。

此项目为前端模拟数据演示（AI 视觉与运营 Agent 走智能座舱后端），不新增独立后台服务；原四仓库 bootstrap 和全量发布保持原范围。

### 多游戏独立发布（Games）

[caibinice/games](https://github.com/caibinice/games) 是独立的游戏仓库，本机 `E:\codes\games`。
2026-10-11 起，每个游戏平级放在 `games/<id>/`，各自维护 public / tests / docs；
共享工具自动发现游戏并生成 `/games/` 大厅。博客不构建游戏，保留共享路由及
`deploy/nginx/games.conf` 镜像，后续博客发布不会覆盖游戏路径。

```powershell
Set-Location E:\codes\games
npm ci
python -m venv .venv
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt
# 新机器复制模板后填写本机值；已有配置时保留原文件
Copy-Item credentials\config.example.ini credentials\config.ini
pwsh -File scripts\deploy.ps1                         # 一次原子发布全部游戏
pwsh -File scripts\deploy.ps1 -Games pindou           # 只更新拼豆，保留其他游戏
pwsh -File scripts\deploy.ps1 -Games goose            # 只更新抓大鹅
pwsh -File scripts\deploy.ps1 -Games 'pindou,goose'   # 同时发布所选游戏
& .\.venv\Scripts\python.exe scripts\verify.py
```

入口执行源码检查、全部游戏 / 构建测试、选定游戏构建、凭据排除审计及 Python 发布测试，
再打包上传 dist。`-BuildOnly` 只运行本地门禁；`-SkipInstall` 仅跳过 `npm ci`。
博客 `scripts/remote/deploy_pindou.py` 是兼容入口，显式转调 `-Games pindou`，而不是发布全部游戏。

- 地址：[游戏大厅](https://caibinice.com/games/)、[拼豆](https://caibinice.com/games/pindou/)、
  [抓大鹅 3D](https://caibinice.com/games/goose/) 等。拼豆原地址、100 关与 Cookie 不变。
- 源码：`games/<id>/` 平级独立，新游戏按同一结构扩展。
- 包：`dist/` 内选定游戏、共享大厅、gzip、manifest v2 / SHA-256，不含凭据或源码工具。
- 服务器：`/opt/games/releases/<UTC时间>-<Git提交>/www/games/<id>/`；
  `/opt/games/www` 原子软链接指向当前完整 release。旧 `/opt/pindou` 保留作迁移回滚。
- Nginx：`/etc/nginx/snippets/ai-platform-routes.conf` 的 `begin-games-static-app` 块，
  映射 `/games/`、`/smartCockpit/api/games/ws` 及所有子游戏，镜像 `deploy/nginx/games.conf`。
- 单发：继承旧完整 release，只替换所选游戏；未选游戏逐文件哈希核验不变。
  批量发：新目录中准备所有产物，再一次切换整个 www。
- 凭据：仅 Games 忽略的 `credentials/config.ini` 的 `[github]` / `[remote.ssh]`，不借用博客环境。
- 回滚：SSH 发布锁、路由哈希并发保护、旧链接 / 配置备份、`nginx -t` / reload，
  再验证发布文件哈希 / MIME / 404 / 博客 / 停车；失败自动恢复，玩家进度保留。
- 原四仓库 bootstrap / 全量发布范围不变，Games 和停车各自独立发布。

详细新增游戏、单发 / 批发及回滚见 [Games 发布手册](https://github.com/caibinice/games/blob/main/docs/deployment.md)。
拼豆历史见 [`pindou-game.md`](pindou-game.md)，抓大鹅实现见
[Goose 说明](https://github.com/caibinice/games/blob/main/games/goose/docs/README.md)。

### 博客独立发布与四仓库全量发布

- **仅发布博客静态站**：运行 `pwsh -File scripts/deploy-blog.ps1`，上传 `dist/` 与
  `protected-media/`，原子切换 `/opt/ai-blog/current` 并开放 `protected-media` 只读权限，
  不覆盖共享 Nginx 配置。
- **仅更新 Nginx 配置**：运行量化 `.venv` 下的 `scripts/remote/deploy_nginx.py`，
  先备份再执行 `nginx -t` 并 reload，失败自动恢复。
- **四仓库统一全量发布**：本地运行 `pwsh -File scripts/deploy.ps1` 会按 lockfile
  重装三个前端依赖，执行博客检查、两个 Java 项目测试/打包及各自前端生产构建，
  再发布量化项目并上传博客与两个 Java 项目的静态文件和 JAR。全量脚本
  `scripts/remote/deploy.py` 已与跨境、智能座舱独立发布脚本对齐全部环境变量
  （含跨境 Yahoo/Rainforest/Apify 与既有 `JWT_SECRET` 保留，以及智能座舱的停车运营、
  高德 MCP、工作流配置和博客 `protected-media` 权限）。
  release 分别位于各自 `/opt/.../releases/<timestamp-commit>`；`current` 软链接原子切换，
  最近保留五版。服务器仅安装 OpenJDK 17 headless。

发布机必须按 [`new-machine-setup.md`](new-machine-setup.md) 将四个仓库以固定
目录名放在同一父目录；四个仓库都使用 `main`。发布脚本启动时会先验证
目录、origin、分支、基础工具和凭据，并在缺少依赖时提示先运行统一 bootstrap。

## 域名、HTTPS 与 ICP

生产主站固定为 `https://caibinice.com`，证书同时包含
`caibinice.com` 与 `www.caibinice.com`；HTTP 和 `www` HTTPS 请求统一
301 到主站。`https://101.132.78.217` 继续使用单独的短期 IP 证书，作为
备案期间的运维备用入口。服务器位于中国内地的阿里云实例时仍应完成域名
ICP 备案；仅完成 A 记录解析并不代表所有公网链路都会持续放行。

```powershell
curl.exe --noproxy "*" -I `
  http://caibinice.com/.well-known/acme-challenge/preflight
```

备案前可通过 DNS-01 TXT 验证签发域名证书，这项验证只依赖 DNS 控制权，
与 80/443 端口是否已放行无关。当前证书目录为
`/opt/ai-quantitative-trading/shared/letsencrypt/live/caibinice.com`，同时覆盖
根域名与 `www`。统一 Nginx 为域名证书和 IP 证书设置独立 TLS server，
公共路由位于 `/etc/nginx/snippets/ai-platform-routes.conf`。

在 AliDNS 最小权限 API 凭据接入前，手工 DNS-01 域名证书设置为
`autorenew = False`，避免定时任务等待人工 TXT 记录；到期前需要再次手工
验证或接入 AliDNS 自动化后重新启用。`ai-quant-cert-renew.timer` 继续负责
短期 IP 证书，运行时间为北京时间 03:17 和 12:17，避开 DeepSeek 峰值
计价时段。

## 凭据优先级与环境文件

环境文件和管理令牌在 `/opt/.../shared`，统一操作口令及签名密钥的本地
副本位于忽略的 `.deploy/action-auth.json`。口令不进入前端、README 或
Git。本机真实凭据遵循以下固定优先级：

1. **项目本地优先**：日常维护以各项目根目录自己的 `credentials.txt` 为准
   （`games` 独立使用 `credentials/config.ini`）。只要项目根目录存在自己的
   `credentials.txt`，构建、发布和推送脚本都优先读取该项目本地文件。
2. **博客目录管自己、无本地文件时回退**：博客根目录被忽略的
   `ai-blog/credentials.txt` 优先管理博客自身配置（GitHub/SSH、本地翻译
   DeepSeek）及平台统一项（`[platform.action]`）；仅当某个兄弟项目根目录
   **没有**自己的 `credentials.txt` 时，才回退读取 `ai-blog/credentials.txt`
   中对应的 `quant.*`、`crossborder.*`、`cockpit.*` 命名空间段（或公共段）。
3. 首次部署所需的统一操作口令来自 `[platform.action] password`；本机签名
   密钥仍只生成在 `.deploy/`，无需跨机器复制。

回滚时将对应项目的 `current` 指向上一 release，修复其
`www/<path>` 软链接并重启对应服务。切换 Nginx 前必须执行
`nginx -t`。

发布完成后会启动一次性 5 分钟资源采样，不增加常驻监控。如果命中
“任一 CPU/内存超过 80%，或两者同时超过 70%”，先停用智能座舱；再次
超阈值再停用跨境后端。结果写入博客 `runtime-status.json`。

生产混淆只提高直接阅读业务 chunk 的成本。公开仓库里的 Vue 源码和
Markdown 文章本来就是公开内容，混淆不能被当作秘密保护。
