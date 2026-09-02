# z.ai Coding Plan Monitor

一个部署在 **Cloudflare Pages** 上的监控仪表板，用于实时查询你的 z.ai Coding Plan 使用量、剩余配额和重置时间。

支持 **多 key 管理**：可添加多个 z.ai 账号的 token，配额面板按账号分组展示。所有 token 经 **AES-GCM 加密**后存入 **Cloudflare D1**，明文绝不返回前端、绝不写日志。

后端通过 Cloudflare Pages Functions（Workers runtime）调用 z.ai 的 monitor API；前端是零依赖的原生 HTML/CSS/JS，每分钟自动刷新。

## 功能

- **多 key 管理**：添加 / 改名 / 换 token / 删除，每个 key 带 id + 名称 + 可选自定义域名
- **加密存储**：AES-GCM(256)，明文仅在 Worker 内存中短暂存在
- **强制访问密码**：所有 key 管理端点受 `ACCESS_PASSWORD` 保护，未配置则拒绝工作
- **5 小时 Token 用量** + **1 个月 MCP 用量**：进度条（绿/黄/红阈值 70%/90%）+ 重置倒计时
- **明细表格**：近 24h 的模型用量、工具 / MCP 用量，按 key 分组
- **自动刷新**（每 60 秒）+ 手动刷新 + 最后更新时间
- 每个上游端点独立容错：单个 key/token 失败不影响其他 key

## 项目结构

```
mydashboard/
├── package.json              # wrangler 依赖 + migrate/genkey 脚本
├── wrangler.toml             # Pages + D1 配置
├── schema.sql                # D1 表定义
├── public/                   # 静态前端
│   ├── index.html · style.css · app.js
└── functions/
    ├── _lib/
    │   ├── zai.js            # z.ai monitor API 客户端（显式 token 版）
    │   ├── crypto.js         # AES-GCM 加解密（Web Crypto）
    │   └── keys.js           # D1 key CRUD
    └── api/
        ├── dashboard.js          # GET /api/dashboard — 多 key 聚合看板（主）
        ├── keys.js               # GET/POST /api/keys
        ├── keys/[id].js          # GET/PATCH/DELETE /api/keys/:id
        ├── keys/[id]/quota.js    # GET /api/keys/:id/quota
        ├── quota.js              # GET /api/quota（旧 env 模式，兼容）
        └── usage.js              # GET /api/usage（旧 env 模式，兼容）
```

## 数据来源

调用 z.ai 的三个 monitor 端点（基于 key 的 `baseUrl`）：

| 端点 | 用途 |
|---|---|
| `GET /api/monitor/usage/quota/limit` | 配额窗口总量（核心） |
| `GET /api/monitor/usage/model-usage` | 模型用量明细（需时间范围） |
| `GET /api/monitor/usage/tool-usage` | 工具 / MCP 用量（需时间范围） |

认证：token 原样放入 `Authorization` 请求头（**非** Bearer 形式），对应你的 `ANTHROPIC_AUTH_TOKEN`。

## 快速开始（本地开发）

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制模板：

```bash
cp .dev.vars.example .dev.vars
```

编辑 `.dev.vars`，填入三项：

```env
# 加密密钥：32 字节 base64。生成命令：npm run genkey
ENCRYPTION_KEY="用 npm run genkey 生成的值"

# 访问密码（必须设置，否则 key 管理功能无法工作）
ACCESS_PASSWORD="你的访问密码"
```

> `.dev.vars` 已 gitignore，不会提交。

### 3. 建本地 D1 数据库 + 建表

```bash
# 创建本地 D1（首次，会生成 wrangler.toml 需要的 database_id）
npx wrangler d1 create zai-dashboard

# 把上一条命令打印的 database_id 填进 wrangler.toml 的 database_id 字段

# 建表（本地 sqlite）
npm run migrate:local
```

### 4. 启动

```bash
npm run dev
```

打开 `http://localhost:8788`，输入访问密码 → 点击 **⚙ 管理 Key** 添加你的 z.ai token。

## 部署到 Cloudflare Pages

### 1. 创建远程 D1 并建表

```bash
npx wrangler d1 create zai-dashboard
# 把打印的 database_id 填进 wrangler.toml

npm run migrate:remote
```

### 2. 部署

```bash
npm run deploy
```

### 3. 配置生产 secrets

```bash
npx wrangler pages secret put ENCRYPTION_KEY    # 粘贴 32 字节 base64 值
npx wrangler pages secret put ACCESS_PASSWORD   # 粘贴访问密码
```

也可在 Cloudflare Dashboard → Pages 项目 → **Settings → Variables and Secrets** 添加。

## API 说明

所有 `/api/dashboard`、`/api/keys*` 端点都要求请求头 `x-access-password: <ACCESS_PASSWORD>`。

### `GET /api/dashboard?hours=24`

主数据源。遍历所有 key 并发查询 z.ai，按 key 分组返回：

```jsonc
{
  "keys": [
    {
      "id": "uuid", "name": "主号", "baseUrl": "https://api.z.ai", "createdAt": 123,
      "usage": {
        "range": { "startTime": "...", "endTime": "...", "hours": 24 },
        "quota": { "limits": [ { "type": "TOKENS_LIMIT", "label": "...", "percentage": 42.5, "resetAt": null } ] },
        "modelUsage": [...],
        "toolUsage":  [...]
      }
    }
  ],
  "hours": 24,
  "fetchedAt": "2026-07-16T03:00:00.000Z"
}
```

### `GET /api/keys` / `POST /api/keys` / `PATCH|DELETE /api/keys/:id`

Key CRUD。返回值**永远不含** token 或密文，只有 `id/name/baseUrl/createdAt/updatedAt`。

### `GET /api/keys/:id/quota?hours=24`

用单个 key 查询 z.ai 配额（管理面板调试用）。

## 安全设计

- **明文 token 仅存在于 Worker 内存**：D1 只存 `base64(iv || AES-GCM密文)`，前端永不接收明文
- `ENCRYPTION_KEY` 作为 Workers secret，不入库不入代码不入日志
- 所有 key 管理端点强制 `ACCESS_PASSWORD`（未设置 → 403 拒绝）
- `GET /api/keys` 返回时由 `keys.js` 的 `toPublic()` 显式过滤密文字段
- D1 备份/导出也只会拿到密文

## 常见问题

**Q：提示「ACCESS_PASSWORD is not configured」？**
A：key 管理功能强制要求访问密码。在 `.dev.vars`（本地）或 Pages secrets（生产）设置 `ACCESS_PASSWORD`。

**Q：进度条 / 表格显示"暂无数据"？**
A：该 key 的 token 可能无效，或 z.ai 返回字段名不同。打开页面底部「原始响应」查看实际 JSON。代码已对多种字段名做容错；若仍不匹配，调整 `functions/_lib/zai.js`。

**Q：重置时间显示"5h 滚动窗口"而非倒计时？**
A：z.ai 的 `quota/limit` 响应未返回明确重置时间戳。若你的响应含别的 reset 字段名，补进 `zai.js` 的 `pickReset()` 候选列表。

**Q：忘记访问密码？**
A：密码本身不存数据库，无法找回。重设 `ACCESS_PASSWORD` 即可（不影响已存的加密 key）。

**Q：更换 `ENCRYPTION_KEY` 后旧 key 失效？**
A：是的，旧密文无法用新密钥解密。换密钥前请用旧密钥导出/重新录入 key，或先删光再换。

## 相关文档

- [z.ai Usage Policy](https://docs.z.ai/devpack/usage-policy)
- [z.ai FAQ（5 小时周期等）](https://docs.z.ai/devpack/faq)
- [Usage Query Plugin（官方配额查询插件）](https://docs.z.ai/devpack/extension/usage-query-plugin)
- [Cloudflare D1 文档](https://developers.cloudflare.com/d1/)
