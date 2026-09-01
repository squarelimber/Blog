# 个人博客

一个轻量的个人主页型静态博客，适合文章更新不频繁的场景。

## 本地运行

```bash
docker compose up -d
```

打开 `http://localhost`。若需要本地运行，请先在 `.env` 中设置 `DOMAIN=localhost`。

## 部署

1. 复制 `.env.example` 为 `.env`；请将默认域名 `chococake.top` 更换为实际个人域名，再确认 Navidrome 地址。
2. 确保域名的 A/AAAA 记录指向服务器，并开放 80、443 端口。
3. 执行 `docker compose up -d`。Caddy 会自动配置 HTTPS。

## 自定义

- 在 `index.html` 中替换站点名称、简介、链接和文章。
- 将 GitHub、邮件、音乐库链接改为你的实际地址。
- 如果不希望通过博客访问音乐库，删除 `Caddyfile` 里 `/music` 的路由及首页音乐库链接。

## 右下角音乐播放器

播放器通过 Subsonic API 读取 Navidrome 的实时"正在播放"：有歌曲在播时镜像显示，没有时点击可随机播放歌库，连不上 Navidrome 时用 `assets/music/demo.mp3`（公共领域曲目）兜底。

### 1. 配置 Navidrome 低权限账户

1. 登录 `https://<你的域名>/music` 管理后台。
2. **管理员 → 用户 → 新增用户**：用户名 `blog`，随机强密码，保持普通用户权限。
3. 若用了多音乐库，只给该账户授权你想公开的库；若点播放报权限错误，再给该账户开启 **Download** 权限。
4. 把用户名和密码填入服务器上的 `music.config.js`（该文件不进版本控制，部署时单独写入）。

### 2. `music.config.js` 字段

```js
window.MUSIC_CONFIG = {
  base: '/music',              // Navidrome 反向代理路径，一般不用改
  username: '',                // 上面创建的账户
  password: '',                // 上面创建的账户密码
  pollInterval: 30000,         // 正在播放轮询间隔（毫秒）
  fallback: {                  // 连不上 Navidrome 时的兜底曲目
    title: 'Demo (Public Domain)',
    artist: 'Free PD Music',
    src: '/assets/music/demo.mp3',
    cover: ''
  }
};
```

> 说明：静态站点无法完全隐藏密钥，该账户是公开页面上的只读凭据。请务必使用专用低权限账户，不要用管理员或常用账户。若不希望任何凭据出现在页面上，需要自行添加一个服务端代理层。

### 3. 本地预览

- 带 Navidrome：`docker compose up -d`，直接访问 `http://localhost`。
- 不带 Navidrome：`python -m http.server` 打开站点，播放器会使用 `demo.mp3` 兜底。
