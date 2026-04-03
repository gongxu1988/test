# Phase 5: 部署和测试 - Context

**Gathered:** 2026-04-03
**Status:** Ready for planning

<domain>
## Phase Boundary

将 Go 后端容器化并部署到微信云托管，将 Cocos Creator 前端构建并上传为微信小游戏，配置数据库和网络环境，进行系统集成测试。不包含 CI/CD 自动化（使用手动流程）。

</domain>

<decisions>
## Implementation Decisions

### 微信云托管 — 后端服务
- **D-01:** 服务实例规格：轻量级（0.25 核 / 0.5GB），适合 MVP 验证阶段
- **D-02:** 固定实例数 1 个，不启用自动扩缩容，手动调整
- **D-03:** 开启 WebSocket 支持 + 客户端心跳保活（Phase 1 已实现），保持长连接存活
- **D-04:** 使用云托管默认域名（`xxx.ap-shanghai.run.tcloudbase.com`），自动 HTTPS，无需自定义域名

### 数据库
- **D-05:** 使用微信云托管内置 MySQL 实例，通过环境变量注入连接信息
- **D-06:** 清理 config.go 中硬编码的数据库密码和敏感默认值，改为空字符串或必填校验

### 前端部署
- **D-07:** 微信开发者工具手动上传流程：Cocos Creator 构建微信小游戏 → 微信开发者工具上传 → 提交审核
- **D-08:** 不配置 CI/CD 自动化，MVP 阶段使用手动流程

### Claude's Discretion
- Dockerfile 构建策略（多阶段 vs 单阶段）和基础镜像选择
- 容器健康检查配置
- 环境变量命名规范和默认值策略
- 云托管 container.config.json 的具体参数
- 系统测试的具体用例和覆盖范围
- 构建脚本的实现细节

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### 后端服务代码
- `backend/cmd/server/main.go` — 服务入口，优雅关闭逻辑（已实现 SIGINT/SIGTERM）
- `backend/internal/config/config.go` — 配置加载，需清理硬编码敏感值
- `backend/go.mod` — Go 依赖管理

### WebSocket 配置
- `.planning/phases/01-backend-infrastructure/01-CONTEXT.md` — WebSocket 连接管理、心跳机制
- `backend/internal/ws/hub.go` — WebSocket Hub 实现
- `backend/internal/ws/handler.go` — WebSocket 连接处理

### 前端构建
- `frontend/tsconfig.json` — TypeScript 构建配置
- `.planning/phases/03-frontend-ui/03-CONTEXT.md` — 前端技术决策（Cocos Creator 3.x）
- `.planning/phases/03-frontend-ui/03-RESEARCH.md` — 微信小游戏规范（主包限制、SafeArea 等）

### 帧同步对战
- `.planning/phases/04-multiplayer-combat/04-CONTEXT.md` — 帧同步架构决策（15fps, 服务端纯转发）
- `backend/internal/game/session.go` — GameSession 帧循环实现
- `backend/internal/game/manager.go` — GameManager 多房间管理

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `config.Load()` — 环境变量加载已就绪，只需清理默认值
- `main.go` graceful shutdown — 已实现优雅关闭，容器化友好
- `db.Init()` — 数据库初始化已支持外部配置

### Established Patterns
- 环境变量配置：`os.LookupEnv` + 默认值回退
- HTTP 路由注册：`api.RegisterRoutes(mux, hub, ...)`
- WebSocket Hub 管理：goroutine 驱动的消息分发

### Integration Points
- 后端监听端口：`SERVER_PORT` 环境变量（默认 8080）
- 数据库连接：`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- 微信配置：`WECHAT_APP_ID`, `WECHAT_APP_SECRET`
- JWT 密钥：`JWT_SECRET`
- 前端 API 地址：`HttpManager` 中的 `_baseUrl` 需要指向云托管域名

</code_context>

<specifics>
## Specific Ideas

- MVP 验证阶段优先简单可用，不追求自动化和高可用
- 敏感信息必须从代码中移除（当前 config.go 暴露了数据库密码和微信 AppID）

</specifics>

<deferred>
## Deferred Ideas

- CI/CD 自动化构建和部署 — 适合正式运营阶段
- 自定义域名 + SSL 证书 — 需要域名备案，正式上线时处理
- 自动扩缩容配置 — 用户量增长后启用
- 压力测试（1000+ 并发）— 需要正式上线前执行

</deferred>

---

*Phase: 05-deployment-testing*
*Context gathered: 2026-04-03*
