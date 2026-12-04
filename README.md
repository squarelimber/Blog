# ChocoCake 个人博客

一个轻量的个人主页型静态博客：零构建工具的原生 SPA 单页应用（hash 路由），支持暗/亮双主题切换，包含首页、旧项目归档、技术随笔、自我测评中心、旋律转谱工作台和留言板，右下角带 Navidrome 悬浮音乐播放器。

线上地址：`https://blog.chococake.top`

## 项目结构

- `index.html` — SPA 壳，内含视图：`#view-home` / `#view-projects` / `#view-tests` / `#view-strengths` / `#view-emotion` / `#view-bigfive` / `#view-post` / `#view-welcome` / `#view-asset` / `#view-qwen` / `#view-ytdlp` / `#view-score` / `#view-guestbook`
- `router.js` — hash 路由（`#/home` `#/projects` `#/tests` `#/strengths` `#/emotion` `#/bigfive` `#/tech` `#/welcome` `#/asset` `#/qwen` `#/ytdlp` `#/score` `#/guestbook`，支持锚点如 `#/projects/education`），并负责归档页视频 `iframe[data-src]` 按视图懒加载与切出卸载（防止后台自动播放）
- `site.js` — 明暗主题切换、页头实时时钟、侧栏（装饰栏/阅读进度/回顶）、右下角悬浮音乐播放器（Navidrome Subsonic API + 自动播放策略 + 首页黑胶同步 + Web Audio 环形频谱）
- `welcome.js` / `article.js` / `motion.js` — 首屏单次欢迎遮罩、文章页自动目录与代码块一键复制、滚动渐显与卡片光效
- `strengths.js` — 优势测评：34 主题 × 6 陈述 = 102 组二选一，20 秒限时，计票计分，官方风格报告（可打印分页）
- `emotion.js` — 情感依恋测试：24 个陈述（焦虑 × 回避双维度），1–5 打分，四类型（安全/焦虑/回避/恐惧）+ 契合度分级报告（可打印）
- `bigfive.js` — 大五人格测试：50 个陈述（含反向题），1–5 打分，五维度 0–100 画像 + 组合解读 + 工作环境建议（可打印）
- `score.js` — 旋律转谱工作台：麦克风录制、音频上传裁剪、双引擎音高识别（Basic Pitch AI + YIN/Viterbi 算法）、主旋律提纯、节奏量化、纯 SVG 高音五线谱、移调/微调、合成试听及 MIDI/SVG/打印导出
- `assets/ai/basic-pitch/` — 自托管按需加载的 Spotify Basic Pitch（Apache-2.0）浏览器推理文件与模型权重（总计约 2 MB，不拖慢首屏）
- `guestbook.js` — 留言板前端（首页内嵌与独立页加载/渲染留言、表单校验、提交）
- `server/guestbook.js` — 留言板后端：零依赖 Node HTTP 服务 + JSON 文件存储（原子写入），`GET/POST /api/messages`、`GET /api/health`
- `music.config.js` — 播放器连接配置（**含凭据，已被 `.gitignore` 排除，不提交**）
- `styles.css` — 全站暗/亮主题样式、移动端响应式布局与打印样式
- `tests/` — 5 套 jsdom 回归测试（`test-site.js` / `test-strengths.js` / `test-emotion.js` / `test-bigfive.js` / `test-score.js`）
- `projects.html` / `strengths.html` / `mysql-reset-password-windows.html` — 仅为旧链接跳转到对应路由

## 本地预览

**不要用 `file://` 双击打开**（JS 路由、fetch、麦克风权限与 AI 模型加载均需要 HTTP/HTTPS）。用静态服务器：

```bash
python -m http.server 8000
# 打开 http://localhost:8000/  （注意是 http，不是直接双击文件）
```

播放器在本地没有 Navidrome 时会用 `assets/music/demo.mp3` 兜底；带完整留言板与 Navidrome 链路请在服务器上 `docker compose up -d` 后访问。

## 测试

```bash
npm install
npm test
```

## 部署（家庭服务器 + EdgeOne）

架构：`浏览器 → EdgeOne(HTTPS) → origin.chococake.top:4443(HTTPS) → NPM → 内网 Caddy:180`

1. 在项目根目录新建 `.env`（**不进版本控制**），填写：
   ```dotenv
   DOMAIN=blog.chococake.top
   NAVIDROME_UPSTREAM=192.168.0.120:4533
   # 可选：留言板数据持久化目录，默认使用 Docker 命名卷 guestbook_data（挂载到容器 /data）
   # 如需绑定宿主机目录，填写宿主机绝对路径即可：
   # GUESTBOOK_DATA_DIR=/path/to/guestbook/data
   ```
2. 服务器上运行 `docker compose up -d`（映射 `180:80`）。compose 内包含：
   - `blog`（`caddy:2-alpine`）：直挂当前项目目录提供静态文件，反代 `/music/*` 与 `/api/*`；日常更新纯前端文件直接 `git pull` 即可生效，无需重启容器。
   - `guestbook`（`node:22-alpine`）：运行 `server/guestbook.js`，数据持久化在容器 `/data`（由 `GUESTBOOK_DATA_DIR` 或默认 `guestbook_data` 卷承载），不随代码更新丢失。
3. Caddy 是纯 HTTP 站点（`http://{$DOMAIN}`），HTTPS 由 EdgeOne/NPM 终结，**不要让它自动签证书**。
4. EdgeOne 回源：协议 HTTPS、端口 4443、回源域名 `origin.chococake.top`（DDNS 指向家里公网 IP，443 入站被封故用 4443）。
5. **每次部署后到 EdgeOne 控制台清除缓存**（`/`、`/index.html` 等），或在 EdgeOne 加“HTML 不缓存”规则一劳永逸。
6. `music.config.js` 需要在服务器上单独写入（不进版本控制）。

## 音乐播放器

- 播放器走 `blog.chococake.top/music/rest/...`（Caddy 反代 + `uri strip_prefix /music` 后转发 Navidrome），同源无 CORS。
- Navidrome 网页端入口是 `music.chococake.top`（NPM 反代）；博客里的“音乐库”链接也指向它。
- 使用**专用低权限账户**（如 guest，只读）：密码写在公开的 `music.config.js` 里，等于公开，务必：只读权限、不开启 Download（否则可下载整个歌库）、定期轮换密码。
- 若 Navidrome 需在子路径下服务网页端，设 `ND_BASEURL=/music`；播放器 API 不受影响。

## 旋律转谱（`#/score`）

纯浏览器本地运行的音频转高音五线谱工作台（导航“转谱”或首页“足迹 → 旋律转谱”进入），无需后端算力：

- **双输入方式**：
  - **麦克风录制**：保留乐器/人声泛音，录完自动峰值归一化（补偿低硬件增益），带实时电平条、实时音高提示与可选节拍器（开节拍器录音自动锁定 BPM），录制与试听时自动暂停右下角背景音乐。
  - **上传音频 + 波形裁剪**：支持 MP3 / WAV / M4A / OGG 等常见格式本地解码，可框选目标旋律或间奏片段并试听原音。
- **双识别引擎**：
  - **AI 神经网络（Spotify Basic Pitch，默认）**：自托管于 `assets/ai/basic-pitch/`，首次使用时按需加载约 2 MB 并由浏览器缓存；内置 **主旋律提纯（Skyline + 连续性过滤 + 高频泛音鬼影抑制）** 与原始推理矩阵缓存，调节灵敏度或音源模式无需重复推理。
  - **极速算法（YIN + Viterbi v2）**：零额外下载，毫秒级出谱，内置带通滤波、谐波/次谐波双向抑制、自动音分校准与 23ms 短窗起音切分。
- **谱面与练习工具**：
  - 换弓/换气短空隙自动闭合 + 相位对齐节拍量化（四分/八分/十六分），纯 SVG 高音五线谱（含连杠、上下加线、调号与临时升降号）与音高轨迹诊断图；
  - 支持 `±1 八度` / `±半音` / 常用调号一键移调、纯净谱/音名/首调简谱标注切换、点击单音微调与文本批量纠错；
  - 支持 `0.5×`–`1.25×` 慢练试听、导出 `.mid` / `.svg` 与 A4 白底黑字谱架打印（PDF）。

## 自我测评（`#/tests`）

三个测评均从导航“测评”进入，数据仅存本机浏览器（`localStorage`），支持断点续测与可打印报告：

- **优势测评（`#/strengths`）**：改编自盖洛普 34 项才干主题的**非官方**测评，102 组二选一、每题 20 秒，生成 Top5 签名主题详情 + 34 项排序 + 领域分布。
- **情感依恋测试（`#/emotion`）**：基于成人依恋理论（焦虑 × 回避双维度），24 个陈述 1–5 打分，识别安全/焦虑/回避/恐惧四类型，含伴侣契合度分级与行动建议（非临床诊断）。
- **大五人格测试（`#/bigfive`）**：基于 OCEAN 模型，50 个陈述（含反向题）1–5 打分，输出五维 0–100 画像、维度组合解读与工作环境建议（非临床诊断）。

## 资产追踪

首页“足迹”区的“资产追踪”入口跳转到 GitHub Pages（`https://squarelimber.github.io/asset-tracker/`），随该仓库自动发布，博客无需维护。

## 留言板

独立页面 `#/guestbook`（导航“留言”）及首页底部留言区：访客可留昵称（默认“匿名”）+ 留言（1–500 字），只增不删。

- 前端 `guestbook.js` 调同源 `/api/messages`；Caddy 把 `/api/messages`、`/api/health` 反代到 `guestbook` 容器（`GUESTBOOK_UPSTREAM`，默认 `guestbook:3999`）。
- 后端 `server/guestbook.js`：零依赖 Node HTTP + JSON 文件存储（原子写入，保留最近 2000 条，列表最多返回 200 条，新→旧）。
- 防护：honeypot 字段（`website` 非空则假装成功、不入库）、同 IP 30 秒 1 条 + 每小时 5 条限频（按 `X-Forwarded-For` 首段）、8KB body 上限、渲染用 `textContent`（防 XSS）。
- API 响应带 `Cache-Control: no-store`，防止 EdgeOne 缓存旧留言列表；部署后照例清 EdgeOne 缓存。
- 本地调试：`cd server && npm start`（默认 `:3999`，可用 `PORT` / `DATA_DIR` 环境变量覆盖）。

## 版本控制

远程仓库：`https://github.com/squarelimber/Blog`（默认分支 `master`）。  
`music.config.js`、`.env`、`node_modules/`、`asset/`、`server/data/` 已在 `.gitignore` 中排除，个人凭据与宿主机挂载路径仅保存在本地/服务器的未追踪配置文件中。
