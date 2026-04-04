# Phase 5: 部署和测试 - Research

**Researched:** 2026-04-03
**Domain:** 微信云托管容器部署 + 微信小游戏发布 + 系统集成测试
**Confidence:** HIGH

## Summary

本阶段将 Go 后端容器化部署到微信云托管，将 Cocos Creator 前端构建发布为微信小游戏，配置云数据库环境，并进行系统集成测试。核心工作包括：编写多阶段 Dockerfile、清理代码中的硬编码敏感信息、适配微信云托管环境变量格式（`MYSQL_ADDRESS` 为 `host:port` 组合格式，与当前 `DB_HOST`/`DB_PORT` 分离格式不同）、配置 container.config.json、在云 MySQL 上初始化表结构、前端 API 地址切换至云托管域名。

关键发现：微信云托管的 MySQL 环境变量使用 `MYSQL_ADDRESS`（host:port 组合）而非分离的 host/port，需要修改 `config.go` 进行适配。当前 config.go 中存在 5 处硬编码敏感信息（包括生产数据库密码和微信 AppID），必须清理。WebSocket 在云托管上存在 1 分钟空闲超时限制，已有的客户端心跳机制可以应对此问题。

**Primary recommendation:** 采用多阶段 Docker 构建 + 微信云托管默认域名直连方案，config.go 改为支持 `MYSQL_ADDRESS` 格式并移除所有硬编码敏感默认值。

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** 服务实例规格：轻量级（0.25 核 / 0.5GB），适合 MVP 验证阶段
- **D-02:** 固定实例数 1 个，不启用自动扩缩容，手动调整
- **D-03:** 开启 WebSocket 支持 + 客户端心跳保活（Phase 1 已实现），保持长连接存活
- **D-04:** 使用云托管默认域名（`xxx.ap-shanghai.run.tcloudbase.com`），自动 HTTPS，无需自定义域名
- **D-05:** 使用微信云托管内置 MySQL 实例，通过环境变量注入连接信息
- **D-06:** 清理 config.go 中硬编码的数据库密码和敏感默认值，改为空字符串或必填校验
- **D-07:** 微信开发者工具手动上传流程：Cocos Creator 构建微信小游戏 → 微信开发者工具上传 → 提交审核
- **D-08:** 不配置 CI/CD 自动化，MVP 阶段使用手动流程

### Claude's Discretion
- Dockerfile 构建策略（多阶段 vs 单阶段）和基础镜像选择
- 容器健康检查配置
- 环境变量命名规范和默认值策略
- 云托管 container.config.json 的具体参数
- 系统测试的具体用例和覆盖范围
- 构建脚本的实现细节

### Deferred Ideas (OUT OF SCOPE)
- CI/CD 自动化构建和部署 — 适合正式运营阶段
- 自定义域名 + SSL 证书 — 需要域名备案，正式上线时处理
- 自动扩缩容配置 — 用户量增长后启用
- 压力测试（1000+ 并发）— 需要正式上线前执行
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| REQ-10 | 部署在微信云托管平台，支持 HTTPS 访问 | Dockerfile 多阶段构建、container.config.json 配置、微信云托管默认域名自动 HTTPS、数据库环境变量适配 |
</phase_requirements>

## Standard Stack

### Core

| Tool | Version | Purpose | Why Standard |
|------|---------|---------|--------------|
| Docker (multi-stage) | — | Go 后端容器化 | 微信云托管官方推荐，官方 Go 示例使用多阶段构建 |
| golang:1.21-alpine | 1.21 | 构建阶段基础镜像 | 匹配 go.mod 中的 `go 1.21.0` 最低版本要求 |
| alpine:latest | 3.x | 运行阶段基础镜像 | 体积小（~5MB），官方 Go 示例标准选择 |
| Cocos Creator | 3.x | 前端构建微信小游戏 | 项目已选定的前端引擎 |
| 微信开发者工具 | latest | 小游戏上传和调试 | 微信官方唯一指定上传工具 |

### Supporting

| Tool | Purpose | When to Use |
|------|---------|-------------|
| container.config.json | 云托管服务初始配置 | 模板部署时使用，手动部署可在控制台配置 |
| .dockerignore | 排除非必要文件 | 构建镜像时减小 context 体积 |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| 多阶段 Docker 构建 | 单阶段构建 | 镜像从 ~20MB 膨胀到 ~850MB，传输和启动更慢 |
| alpine 运行镜像 | scratch | scratch 更小但没有 shell 和 ca-certificates，调试困难 |
| 默认域名直连 | `wx.cloud.callContainer` | 云调用更安全（自动携带 openid），但需重构整个 HttpManager/WebSocketManager，与现有 JWT 架构冲突 |

## Architecture Patterns

### Recommended Project Structure
```
backend/
├── Dockerfile              # 多阶段构建
├── .dockerignore           # 排除 .git, .DS_Store, server 二进制等
├── container.config.json   # 云托管初始配置
├── cmd/server/main.go      # 入口（已存在）
├── internal/config/config.go # 配置（需修改）
└── migrations/             # SQL 初始化脚本（已存在）
```

### Pattern 1: 多阶段 Docker 构建

**What:** 分离构建环境和运行环境，显著减小最终镜像体积
**When to use:** Go 应用容器化（所有场景）
**Example:**

```dockerfile
# Source: https://github.com/WeixinCloud/wxcloudrun-golang/blob/main/Dockerfile
FROM golang:1.21-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o main ./cmd/server

FROM alpine:latest
RUN apk add --no-cache ca-certificates tzdata \
    && cp /usr/share/zoneinfo/Asia/Shanghai /etc/localtime \
    && echo Asia/Shanghai > /etc/timezone
WORKDIR /app
COPY --from=builder /app/main .
EXPOSE 8080
CMD ["/app/main"]
```

### Pattern 2: 环境变量适配层

**What:** config.go 同时支持微信云托管环境变量格式和本地开发格式
**When to use:** 同一份代码在本地开发和云托管环境运行

```go
func Load() *Config {
    // 优先使用微信云托管环境变量 MYSQL_ADDRESS (host:port)
    mysqlAddr := os.Getenv("MYSQL_ADDRESS")
    dbHost, dbPort := "", "3306"
    if mysqlAddr != "" {
        parts := strings.SplitN(mysqlAddr, ":", 2)
        dbHost = parts[0]
        if len(parts) > 1 {
            dbPort = parts[1]
        }
    } else {
        dbHost = os.Getenv("DB_HOST")
        dbPort = getEnv("DB_PORT", "3306")
    }

    return &Config{
        DBHost:     dbHost,
        DBPort:     dbPort,
        DBUser:     getEnvRequired("MYSQL_USERNAME", "DB_USER"),
        DBPassword: getEnvRequired("MYSQL_PASSWORD", "DB_PASSWORD"),
        // ...
    }
}
```

### Pattern 3: 健康检查端点

**What:** `/api/health` 端点用于云托管存活探针
**When to use:** 容器化服务必须提供

当前代码已有 `HandleHealth` 实现（返回 `{"status":"ok"}`），可直接配置为健康检查路径。建议增强为同时检查数据库连接：

```go
func HandleHealth(w http.ResponseWriter, r *http.Request) {
    status := "ok"
    if err := db.DB.Ping(); err != nil {
        status = "degraded"
        w.WriteHeader(http.StatusServiceUnavailable)
    }
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]string{"status": status})
}
```

### Pattern 4: 前端 API 地址配置

**What:** 前端通过配置文件或构建时注入云托管域名
**When to use:** 前端构建时切换开发/生产 API 地址

当前 `HttpManager.setBaseUrl()` 在某处被调用时设置地址。部署时需确保：
- HTTP 地址：`https://xxx.ap-shanghai.run.tcloudbase.com`
- WebSocket 地址：自动通过 `baseUrl.replace(/^http/, 'ws')` 推导为 `wss://xxx.ap-shanghai.run.tcloudbase.com/ws`

### Anti-Patterns to Avoid
- **硬编码敏感信息到 Dockerfile ENV:** 不要在 Dockerfile 中使用 ENV 设置密码，应通过云托管控制台的环境变量注入
- **使用 `latest` 标签作为构建基础镜像:** builder 镜像应锁定 Go 版本（`golang:1.21-alpine`）
- **在容器中存储状态:** 云托管容器是无状态的，重启后本地文件丢失

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SSL/HTTPS | 自签证书或 Let's Encrypt | 微信云托管默认域名自动 HTTPS | 云托管自动处理 TLS 终止 |
| 数据库初始化 | 手写 Go 迁移工具 | container.config.json 的 `executeSQLs` 或手动在控制台执行 | MVP 阶段手动初始化即可 |
| 日志收集 | 自建日志系统 | container.config.json `customLogs: "stdout"` | 云托管自动收集 stdout 日志 |
| 负载均衡/反向代理 | nginx/traefik | 云托管内置流量管理 | 单实例 MVP 不需要额外网关 |

## Common Pitfalls

### Pitfall 1: MYSQL_ADDRESS 格式不匹配
**What goes wrong:** 微信云托管的 `MYSQL_ADDRESS` 是 `host:port` 组合格式（如 `10.0.0.1:3306`），但当前 config.go 期望分离的 `DB_HOST` 和 `DB_PORT`
**Why it happens:** 微信云托管的环境变量命名和格式与通用约定不同
**How to avoid:** config.go 必须增加 `MYSQL_ADDRESS` 解析逻辑，优先使用云托管变量，回退到 `DB_HOST`/`DB_PORT`
**Warning signs:** 容器启动后立即报 "failed to init db" 错误

### Pitfall 2: 硬编码生产凭据已提交到 Git
**What goes wrong:** 当前 config.go 包含真实生产数据库密码（`rhAR2ddT`）和 AppID（`wxc85d07ba364deca1`）作为默认值
**Why it happens:** 开发期间为方便直接硬编码，忘记清理
**How to avoid:** 将所有敏感默认值改为空字符串，启动时校验必填项非空。**注意：已提交到 Git 的密码应视为已泄露，部署后应更换**
**Warning signs:** `git log` 中可以看到明文密码

### Pitfall 3: WebSocket 空闲断连
**What goes wrong:** 微信云托管对 WebSocket 有 ~1 分钟空闲超时，超时后连接被强制关闭（1006 错误码），且此超时不可配置
**Why it happens:** 云托管的负载均衡层有内置超时
**How to avoid:** 客户端心跳间隔应 ≤30 秒（当前 Phase 1 已实现心跳机制，需确认间隔符合要求）
**Warning signs:** 玩家在等待房间时突然断连

### Pitfall 4: 容器时区默认 UTC
**What goes wrong:** Alpine 容器默认时区为 UTC，数据库 TIMESTAMP 字段和日志时间与预期不符
**Why it happens:** 基础镜像不包含时区数据
**How to avoid:** Dockerfile 中安装 `tzdata` 并设置 `Asia/Shanghai`
**Warning signs:** 日志和数据库记录时间差 8 小时

### Pitfall 5: Go 模块路径与构建目录
**What goes wrong:** Dockerfile 的 `go build` 路径不对导致编译失败
**Why it happens:** go.mod 位于 `backend/` 子目录而非仓库根目录，Dockerfile 的 WORKDIR 和 COPY 路径必须对齐
**How to avoid:** Dockerfile 放在 `backend/` 目录，WORKDIR 设为 `/app`，构建命令为 `go build -o main ./cmd/server`
**Warning signs:** 编译报错 "cannot find module"

### Pitfall 6: 前端 WebSocket URL 推导出错
**What goes wrong:** `baseUrl.replace(/^http/, 'ws')` 对 HTTPS URL 的处理：`https://` → `wss://`（正确），但开发环境 `http://` → `ws://`（也正确）。但如果 baseUrl 不以 `http` 开头则推导失败
**Why it happens:** 正则替换对前缀敏感
**How to avoid:** 确保 `setBaseUrl` 始终传入完整的 HTTP URL（含协议）
**Warning signs:** WebSocket 连接失败，控制台报 URL 格式错误

### Pitfall 7: 公网直连与云调用混用导致配置判断错误
**What goes wrong:** 若继续沿用 `XMLHttpRequest` / `wx.request` 直连公网域名，就仍然要维护 HTTPS 域名与白名单；若改为 `wx.cloud.callContainer`，则现有 HTTP 抽象层需要适配微信云调用返回结构
**Why it happens:** `wx.cloud.callContainer` 是微信 SDK 专有 API，返回结构与 `XMLHttpRequest` / `wx.request` 不同，但它可以绕过公网域名白名单要求
**How to avoid:** 优先在小游戏环境使用 `wx.cloud.callContainer` / `wx.cloud.connectContainer`；仅在本地调试或临时回退时使用公网直连
**Warning signs:** 运行时仍在请求公网域名，且后台要求手工配置白名单

## Code Examples

### Dockerfile（推荐完整版本）

```dockerfile
FROM golang:1.21-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o main ./cmd/server

FROM alpine:latest
RUN apk add --no-cache ca-certificates tzdata \
    && cp /usr/share/zoneinfo/Asia/Shanghai /etc/localtime \
    && echo Asia/Shanghai > /etc/timezone
WORKDIR /app
COPY --from=builder /app/main .
COPY --from=builder /app/migrations ./migrations
EXPOSE 8080
CMD ["/app/main"]
```

### .dockerignore

```
.git
.DS_Store
*.md
server
.planning
frontend
```

### container.config.json

```json
{
  "containerPort": 8080,
  "dockerfilePath": "Dockerfile",
  "buildDir": "",
  "minNum": 1,
  "maxNum": 1,
  "cpu": 0.25,
  "mem": 0.5,
  "policyType": "cpu",
  "policyThreshold": 80,
  "envParams": {},
  "customLogs": "stdout",
  "initialDelaySeconds": 2,
  "dataBaseName": "wechat_db",
  "executeSQLs": [
    "CREATE DATABASE IF NOT EXISTS wechat_db;",
    "USE wechat_db;",
    "CREATE TABLE IF NOT EXISTS users (id BIGINT PRIMARY KEY AUTO_INCREMENT, openid VARCHAR(255) UNIQUE NOT NULL, nickname VARCHAR(255), avatar_url VARCHAR(512), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP);",
    "CREATE TABLE IF NOT EXISTS rooms (id BIGINT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(50) NOT NULL, owner_id BIGINT NOT NULL, max_players INT NOT NULL, current_players INT NOT NULL DEFAULT 0, status ENUM('waiting','playing','finished') NOT NULL DEFAULT 'waiting', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, INDEX idx_owner_id (owner_id), INDEX idx_status (status), INDEX idx_created_at (created_at));",
    "CREATE TABLE IF NOT EXISTS room_players (id BIGINT PRIMARY KEY AUTO_INCREMENT, room_id BIGINT NOT NULL, player_id BIGINT NOT NULL, joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, left_at TIMESTAMP NULL, INDEX idx_room_id (room_id), INDEX idx_player_id (player_id));"
  ]
}
```

### config.go 改造参考

```go
func Load() *Config {
    dbHost, dbPort := parseDBAddress()
    dbUser := getEnvAny("MYSQL_USERNAME", "DB_USER")
    dbPass := getEnvAny("MYSQL_PASSWORD", "DB_PASSWORD")

    cfg := &Config{
        DBHost:          dbHost,
        DBPort:          dbPort,
        DBUser:          dbUser,
        DBPassword:      dbPass,
        DBName:          getEnv("DB_NAME", "wechat_db"),
        JWTSecret:       os.Getenv("JWT_SECRET"),
        ServerPort:      getEnv("SERVER_PORT", "8080"),
        WeChatAppID:     os.Getenv("WECHAT_APP_ID"),
        WeChatAppSecret: os.Getenv("WECHAT_APP_SECRET"),
    }
    cfg.validate()
    return cfg
}

func parseDBAddress() (host, port string) {
    if addr := os.Getenv("MYSQL_ADDRESS"); addr != "" {
        parts := strings.SplitN(addr, ":", 2)
        host = parts[0]
        if len(parts) > 1 {
            port = parts[1]
        } else {
            port = "3306"
        }
        return
    }
    return os.Getenv("DB_HOST"), getEnv("DB_PORT", "3306")
}

func getEnvAny(keys ...string) string {
    for _, k := range keys {
        if v := os.Getenv(k); v != "" {
            return v
        }
    }
    return ""
}

func (c *Config) validate() {
    required := map[string]string{
        "DB_HOST or MYSQL_ADDRESS": c.DBHost,
        "DB_USER or MYSQL_USERNAME": c.DBUser,
        "DB_PASSWORD or MYSQL_PASSWORD": c.DBPassword,
        "JWT_SECRET": c.JWTSecret,
        "WECHAT_APP_ID": c.WeChatAppID,
    }
    for name, val := range required {
        if val == "" {
            log.Fatalf("required config missing: %s", name)
        }
    }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| 小程序 `wx.request` + 服务器域名配置 | `wx.cloud.callContainer` 云调用 | 基础库 2.21.1+ | 自动携带用户身份，免域名备案，更安全 |
| 小程序 `wx.connectSocket` | `wx.cloud.connectContainer` 云 WS | 基础库 2.21.1+ | 与 callContainer 一致的优势 |
| 手动 `go build` + SCP | Docker 容器化 + 云托管流水线 | 微信云托管推出后 | 标准化部署，可复现环境 |

**注意：** 若前端改为 `wx.cloud.callContainer` / `wx.cloud.connectContainer`，则小游戏侧无需再配置公网域名白名单；只有继续使用 `wx.request` / `wx.connectSocket` 直连云托管默认域名时，才需要域名白名单。

## Open Questions

1. **前端 baseUrl 在哪里设置？**
   - What we know: `HttpManager.setBaseUrl()` 方法存在，但在已审查的代码中未找到调用点（可能在 Cocos Creator 场景初始化脚本中）
   - What's unclear: 具体在哪个场景/脚本中调用 setBaseUrl
   - Recommendation: 在 LoginController 或场景初始化时 hardcode 云托管域名，或通过游戏配置文件管理

2. **微信小游戏服务器域名配置**
   - What we know: 使用默认域名直连时，需要在微信公众平台 → 开发 → 开发设置 → 服务器域名中配置 `xxx.ap-shanghai.run.tcloudbase.com`
   - What's unclear: 是否需要单独配置 WebSocket 合法域名（wss://）
   - Recommendation: 在平台中同时配置 request 合法域名和 socket 合法域名

3. **container.config.json 中 executeSQLs 的外键约束**
   - What we know: 原始 migrations 有 FOREIGN KEY 约束，但 executeSQLs 是单条执行的
   - What's unclear: 执行顺序是否保证，外键引用是否能正常创建
   - Recommendation: executeSQLs 中简化为 `IF NOT EXISTS` 建表语句（不含外键），后续手动添加约束或在应用层保证一致性

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Go | 后端编译 | ✓ | 1.23.2 | — |
| Docker | 本地构建测试 | ✗ | — | 直接在云托管控制台构建（推送代码自动构建） |
| Cocos Creator | 前端构建 | ✗ (CLI) | — | 需通过 GUI 应用构建，非 CLI 操作 |
| 微信开发者工具 | 小游戏上传 | 需手动操作 | — | 无替代方案，必须使用 |

**Missing dependencies with no fallback:**
- 微信开发者工具 — 上传小游戏的唯一途径，需用户在本地安装并手动操作

**Missing dependencies with fallback:**
- Docker — 本地不可用，但可直接将代码推送到云托管代码仓库，由云端自动构建镜像
- Cocos Creator — 非 CLI 工具，需用户在 GUI 中手动构建

## Sources

### Primary (HIGH confidence)
- [WeixinCloud/wxcloudrun-golang](https://github.com/WeixinCloud/wxcloudrun-golang) — 官方 Go 语言示例项目，Dockerfile 和 container.config.json 参考
- [容器内变量信息 | 微信开放文档](https://developers.weixin.qq.com/minigame/dev/wxcloudrun/src/development/weixin/) — 完整环境变量列表（MYSQL_ADDRESS 格式、CBR_ENV_ID、请求 Header 中的 X-WX-OPENID 等）
- [发布到微信小游戏 | Cocos Creator 3.6](https://docs.cocos.com/creator/3.6/manual/zh/editor/publish/publish-wechatgame.html) — 构建发布流程和包体限制
- [wx.cloud.callContainer 技术原理](https://developers.weixin.qq.com/minigame/dev/wxcloudrun/src/practice/call.html) — 云调用 vs 域名直连的对比

### Secondary (MEDIUM confidence)
- [微信云托管 WebSocket 实战](https://cloud.tencent.com/developer/article/1931589) — WebSocket 连接方式和超时说明
- [WebSocket 心跳与重连策略](https://cloud.tencent.com/developer/article/2590628) — 心跳间隔和指数退避建议

### Tertiary (LOW confidence)
- 微信开放社区用户反馈 — WebSocket 约 1 分钟空闲超时（无官方文档明确说明具体秒数）

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — 基于微信官方 Go 示例项目和官方文档
- Architecture: HIGH — Dockerfile 模式成熟，config.go 改造逻辑清晰
- Pitfalls: HIGH — MYSQL_ADDRESS 格式差异、硬编码敏感信息通过代码审查确认
- WebSocket 超时: MEDIUM — 社区反馈多但官方未给出精确数值
- 前端部署: MEDIUM — Cocos Creator 构建流程为 GUI 操作，非自动化

**Research date:** 2026-04-03
**Valid until:** 2026-05-03（微信云托管 API 稳定，30 天有效）
