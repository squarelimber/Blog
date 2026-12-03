# ChocoCake 个人博客

一个轻量的个人主页型静态博客：SPA 单页应用（hash 路由），包含首页、项目归档、优势测评（盖洛普式）、技术笔记和留言板，右下角带 Navidrome 音乐播放器。

## 项目结构

- `index.html` — SPA 壳，内含视图：`#view-home` / `#view-projects` / `#view-strengths` / `#view-post` / `#view-asset` / `#view-tests`（测评中心）/ `#view-emotion` / `#view-bigfive` / `#view-guestbook`
- `router.js` — hash 路由（`#/home` `#/projects` `#/strengths` `#/tech` `#/asset` `#/tests` `#/emotion` `#/bigfive` `#/guestbook`，支持锚点如 `#/projects/education`）
- `site.js` — 侧栏（装饰栏/进度/回顶）、右下角音乐播放器（Navidrome Subsonic API + 自动播放策略）
- `strengths.js` — 优势测评：34 主题 × 6 陈述 = 102 组二选一，20 秒限时，计票计分，官方风格报告（可打印分页）
- `emotion.js` — 情感依恋测试：18 个陈述（焦虑 × 回避双维度），1–5 打分，四类型（安全/焦虑/回避/恐惧）+ 契合度分级报告（可打印）
- `bigfive.js` — 大五人格测试：50 个陈述（含反向题），1–5 打分，五维度 0–100 画像 + 组合解读 + 工作环境建议（可打印）
- `guestbook.js` — 留言板前端（加载/渲染留言、表单校验、提交）
- `server/guestbook.js` — 留言板后端：零依赖 Node HTTP 服务 + JSON 文件存储（原子写入），`GET/POST /api/messages`、`GET /api/health`
- `music.config.js` — 播放器连接配置（**含凭据，已被 .gitignore 排除，不提交**）
- `styles.css` — 全部样式
- `tests/` — jsdom 回归测试（`npm test`）
- `projects.html` / `strengths.html` / `mysql-reset-password-windows.html` — 仅为旧链接跳转到对应路由

## 本地预览

**不要用 file:// 双击打开**（JS 路由、fetch 都无法工作）。用静态服务器：

```bash
python -m http.server 8000
# 打开 http://localhost:8000/  （注意是 http，不是直接双击文件）
```

播放器在本地没有 Navidrome 时会用 `assets/music/demo.mp3` 兜底；带完整链路请在服务器上 `docker compose up -d` 后访问。

## 测试

```bash
npm install
npm test
```

## 部署（家庭服务器 + EdgeOne）

架构：`浏览器 → EdgeOne(HTTPS) → origin.chococake.top:4443(HTTPS) → NPM → 内网 Caddy:180`

1. 复制 `.env.example` 为 `.env`，填写：
   ```
    DOMAIN=blog.chococake.top
    NAVIDROME_UPSTREAM=192.168.0.120:4533
    GUESTBOOK_UPSTREAM=guestbook:3999
    ```
2. 服务器上把项目目录挂载进 Caddy 容器（`docker compose up -d`，映射 `180:80`）。compose 里还有 `guestbook` 服务（node:22-alpine），留言数据存在 `guestbook_data` 卷里，不随代码更新丢失。
3. Caddy 是纯 HTTP 站点（`http://{$DOMAIN}`），HTTPS 由 EdgeOne/NPM 终结，**不要让它自动签证书**。
4. EdgeOne 回源：协议 HTTPS、端口 4443、回源域名 `origin.chococake.top`（DDNS 指向家里公网 IP，443 入站被封故用 4443）。
5. **每次部署后到 EdgeOne 控制台清除缓存**（`/`、`/index.html` 等），或在 EdgeOne 加"HTML 不缓存"规则一劳永逸。
6. `music.config.js` 需要在服务器上单独写入（不进版本控制）。

## 音乐播放器

- 播放器走 `blog.chococake.top/music/rest/...`（Caddy 反代 + `uri strip_prefix /music` 后转发 Navidrome），同源无 CORS。
- Navidrome 网页端入口是 `music.chococake.top`（NPM 反代）；博客里的"音乐库"链接也指向它。
- 使用**专用低权限账户**（如 guest，只读）：密码写在公开的 `music.config.js` 里，等于公开，务必：只读权限、不开启 Download（否则可下载整个歌库）、定期轮换密码。
- 若 Navidrome 需在子路径下服务网页端，设 `ND_BASEURL=/music`；播放器 API 不受影响。

## 优势测评

改编自盖洛普 34 项才干主题的**非官方**测评：102 组二选一、每题 20 秒、结果生成官方风格的签名主题报告（Top5 详情 + 34 项排序 + 领域分布），可保存/打印为 PDF。数据仅存本机浏览器（localStorage）。

## 情感依恋测试

基于成人依恋理论（焦虑 × 回避双维度）的**自我探索**测试：24 个陈述 1–5 打分，约 4–6 分钟，识别安全/焦虑/回避/恐惧四类型，报告含类型详解、维度分数、**更适合你的伴侣类型（契合度分级）**与行动建议，可打印。非临床诊断。

## 大五人格测试

基于大五人格模型（OCEAN）的**自我探索**测试：50 个陈述（含反向题）1–5 打分，约 10–12 分钟，输出开放性/尽责性/外向性/宜人性/神经质五维 0–100 画像，报告含每维度详解（低/中/高区间）、**维度组合解读**与**适合你的工作环境建议**，可打印。非临床诊断。

三个测评都从导航"测评"进入（`#/tests`）。

## 资产追踪

首页"足迹"区的"资产追踪"入口跳转到 GitHub Pages（`https://squarelimber.github.io/asset-tracker/`），随该仓库自动发布，博客无需维护。

## 留言板

独立页面 `#/guestbook`（导航"留言"）：访客可留昵称（默认"匿名"）+ 留言（1–500 字），只增不删。

- 前端 `guestbook.js` 调同源 `/api/messages`；Caddy 把 `/api/messages`、`/api/health` 反代到 `guestbook` 容器（`GUESTBOOK_UPSTREAM`，默认 `guestbook:3999`）。
- 后端 `server/guestbook.js`：零依赖 Node HTTP + JSON 文件存储（原子写入，保留最近 2000 条，列表最多返回 200 条，新→旧）。
- 防护：honeypot 字段（`website` 非空则假装成功、不入库）、同 IP 30 秒 1 条 + 每小时 5 条限频（按 `X-Forwarded-For` 首段）、8KB body 上限、渲染用 `textContent`（防 XSS）。
- API 响应带 `Cache-Control: no-store`，防止 EdgeOne 缓存旧留言列表；部署后照例清 EdgeOne 缓存。
- 本地调试：`cd server && npm start`（默认 :3999，可用 `PORT` / `DATA_DIR` 环境变量覆盖）。

## 版本控制

本地 git 仓库（不推远程）。`music.config.js`、`.env`、`node_modules/`、`server/data/`（留言板运行时数据）已在 `.gitignore` 中排除。
