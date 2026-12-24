# Fish · AI Engineering Notes

Fish 的多语言个人博客：用工程经验连接量化研究、数据智能与企业级
AI。Vue 3 + TypeScript + Vite SSG 构建，服务器只托管静态文件。

## 功能

- 中文根路径，英文 `/en/`、日文 `/ja/`，文章内容保持三语同步。
- `bright`、`tech-black`、`cute-pink` 三套持久化主题。
- 首页、文章、项目、官方 AI 动态、匿名留言和隐藏管理页。
- 文章表格使用主题自适应样式，窄屏设备可横向滚动阅读。
- 文章高清配图保存在 `protected-media/images/`，公开目录只放模糊预览图
  （`public/images-preview/`，由 `scripts/build-media-previews.py` 生成），
  登录后通过 `/api/blog/media/*` 查看原图。
- 预渲染 metadata、分享图、站点地图；支持减少动效、减少透明度和高
  对比度偏好。
- 留言、AI 新闻、博客用户登录与受保护媒体代理复用 AI 量化 FastAPI/MySQL，
  不运行额外博客后端。
- AI 动态每 6 小时生成稳定快照，仅保留最近 7 天内容，并支持来源筛选
  与分页。

## 本地开发

在新机器复现四仓库时，先阅读
[`docs/new-machine-setup.md`](docs/new-machine-setup.md)。它固定了四个目录名、
分支、凭据优先级校验、依赖安装、统一部署和 GitHub 代理推送方式。

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

DeepSeek 只在开发阶段生成静态翻译：

```powershell
pwsh -File scripts/translate-content.ps1
```

### 凭据维护与优先级规则

- **日常维护以各项目自己的 `credentials.txt` 为准**：只要兄弟项目根目录
  存在本地 `credentials.txt`，该项目的构建、发布和推送都优先读取它自己的
  本地文件。
- **博客根目录的 `ai-blog/credentials.txt` 优先管理博客自身与平台共享项**
  （如博客 GitHub/SSH、本地翻译 DeepSeek API、`[platform.action]` 统一操作
  口令）；**仅当其他项目目录下没有自己的 `credentials.txt` 时，才由博客
  根目录的 `credentials.txt`（按 `quant.*`、`crossborder.*`、`cockpit.*`
  命名空间）作为回退覆盖**。
- `games` 仓库独立使用 `games/credentials/config.ini`，不借用博客凭据。
- 需要把各项目本地配置汇总到博客回退文件时可运行（不会输出任何值）：

```powershell
pwsh -File scripts/sync-shared-credentials.ps1
```

脱敏结构见 [`credentials.example.txt`](credentials.example.txt)。DeepSeek
token 只在本地翻译或部署阶段读取，不进入浏览器。
生产构建关闭 source map，仅保守混淆自有业务 chunk；vendor 不混淆。

首次部署所需的统一操作口令放在博客 `credentials.txt` 的 `[platform.action]`，
签名密钥由脚本写入被忽略的 `.deploy/`。

## 部署

统一 Nginx、Java 内存上限、release 与回滚说明见
[`docs/deployment.md`](docs/deployment.md)。默认生产地址：
[https://caibinice.com/](https://caibinice.com/)。域名证书可在 ICP 备案完成前
通过 DNS-01 签发；备案仍决定中国内地阿里云公网入口是否持续、稳定放行。

## 新增三维停车项目

`E:\codes\3dSmartParking` 是独立静态前端，对应
[3dSmartParking](https://github.com/caibinice/3dSmartParking)。
线上入口：[桌面版](https://caibinice.com/smartParking/)、
[手机版](https://caibinice.com/smartParking/mobile)。
项目使用独立发布脚本，不随原三个服务的全量发布重新构建。
共享 GitHub 提交脚本支持 `-Project parking`，本地无 `credentials.txt` 时
回退读取博客共享 token 并使用 `127.0.0.1:20808` 代理。

部署方式见 [`docs/deployment.md`](docs/deployment.md) 中的三维停车说明。

## 独立 Games 仓库

拼豆、抓大鹅 3D、僵尸等游戏的源码、素材、关卡、测试和构建发布工具统一放在
[caibinice/games](https://github.com/caibinice/games)，本机 `E:\codes\games`。
各游戏在 `games/<id>` 平级目录维护。
线上入口：[游戏大厅](https://caibinice.com/games/)、[拼就完了](https://caibinice.com/games/pindou/)、
[抓大鹅 3D](https://caibinice.com/games/goose/) 等。Nginx 映射统一的 `/opt/games/www`，不包含在博客 `dist` 中。

发布在 games 执行 `pwsh -File scripts/deploy.ps1`：先构建 `dist`，再一次原子发布全部游戏。
`-Games pindou` 或 `-Games goose` 单独更新一个，`-Games 'pindou,goose'` 批量发布，未选游戏保持原样。
真实 GitHub / SSH 配置仅放在 games 忽略的 `credentials/config.ini`，不借用博客凭据。
博客仅保留共享路由、兼容发布入口及
[`docs/deployment.md`](docs/deployment.md) 中的发布说明；新仓库详细手册见
[Games 部署文档](https://github.com/caibinice/games/blob/main/docs/deployment.md)。

## License

[MIT](LICENSE)
