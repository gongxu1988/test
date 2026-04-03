# Phase 1: 后端基础架构 - 实现计划

## 概述

**阶段目标:** 建立 Go 后端基础，实现 WebSocket 服务器、微信认证和用户管理功能。

**交付物:**
- 可编译运行的 Go 项目
- 功能完整的 WebSocket 服务器
- 微信登录集成
- MySQL 用户数据持久化

**时间框架:** Phase 1 完成后，系统具备基本的连接、认证和用户管理能力。

---

## 实现计划

### Task 1: 项目初始化与基础架构搭建

**目标:** 建立标准 Go 项目结构，配置依赖管理和基础框架。

**具体步骤:**
1. 初始化 Go 模块 (`go mod init`)
2. 创建标准项目目录结构:
   - `cmd/server/` - 主程序入口
   - `internal/config/` - 配置管理
   - `internal/db/` - 数据库层
   - `internal/auth/` - 认证逻辑
   - `internal/ws/` - WebSocket 处理
   - `pkg/models/` - 数据模型
3. 添加核心依赖:
   - `github.com/gorilla/websocket`
   - `github.com/go-sql-driver/mysql`
   - `github.com/golang-jwt/jwt/v5`
4. 创建基础配置系统 (环境变量 + 配置文件)
5. 实现日志系统

**验收标准:**
- 项目可编译: `go build ./cmd/server`
- 所有依赖正确安装: `go mod tidy` 无错误
- 项目结构符合标准 Go 布局
- 配置系统可正常加载

**依赖关系:** 无 (首个任务)

---

### Task 2: MySQL 数据库设计与连接池实现

**目标:** 建立数据库连接、创建用户表、实现连接池管理。

**具体步骤:**
1. 设计用户表 schema:
   ```sql
   CREATE TABLE users (
     id BIGINT PRIMARY KEY AUTO_INCREMENT,
     openid VARCHAR(255) UNIQUE NOT NULL,
     nickname VARCHAR(255),
     avatar_url VARCHAR(512),
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
   );
   ```
2. 实现 `internal/db/mysql.go`:
   - 数据库连接初始化
   - 连接池配置 (MaxOpenConns=25, MaxIdleConns=5)
   - 健康检查
3. 创建 `internal/db/user.go`:
   - `GetUserByOpenID()` - 查询用户
   - `CreateUser()` - 创建用户
   - `UpdateUser()` - 更新用户信息
4. 编写数据库迁移脚本 (`migrations/001_init.sql`)
5. 实现数据库初始化函数

**验收标准:**
- 连接池正常工作，无连接泄漏
- 用户表创建成功
- CRUD 操作可正常执行
- 连接超时和错误处理正确

**依赖关系:** Task 1 (需要项目结构和配置系统)

---

### Task 3: JWT 认证与微信登录集成

**目标:** 实现 JWT token 生成/验���和微信登录 API 集成。

**具体步骤:**
1. 实现 `internal/auth/jwt.go`:
   - `GenerateToken(openid string)` - 生成 JWT (HS256, 24小时过期)
   - `ValidateToken(tokenString string)` - 验证 token
   - `ExtractOpenID(tokenString string)` - 提取 openid
2. 实现 `internal/auth/wechat.go`:
   - `ExchangeCodeForSession(code string)` - 调用微信 API 获取 session_key 和 openid
   - 错误处理和重试逻辑
3. 创建登录端点处理:
   - 接收微信授权 code
   - 调用微信 API
   - 查询或创建用户
   - 生成 JWT token
4. 实现 token 刷新机制 (可选: 刷新 token)
5. 编写认证中间件

**验收标准:**
- JWT token 生成和验证正确
- 微信 API 调用成功
- 用户自动创建或更新
- Token 过期时间符合要求 (24小时)
- 错误处理完善

**依赖关系:** Task 2 (需要用户数据库操作)

---

### Task 4: WebSocket 服务器与连接管理

**目标:** 实现 WebSocket 服务器、连接池、心跳机制和连接生命周期管理。

**具体步骤:**
1. 实现 `internal/ws/hub.go`:
   - 连接池管理 (map[*Client]bool)
   - 广播消息队列
   - 连接注册/注销
2. 实现 `internal/ws/client.go`:
   - 客户端连接结构体
   - 消息读写循环
   - 心跳发送 (30秒间隔)
   - 超时检测 (5分钟无心跳响应)
3. 实现 `internal/ws/handler.go`:
   - WebSocket 升级处理
   - Token 验证中间件
   - 连接建立/断开逻辑
4. 实现心跳机制:
   - 服务器每 30 秒发送 ping
   - 客户端响应 pong
   - 5 分钟无响应则断开
5. 实现消息路由和处理框架

**验收标准:**
- WebSocket 连接建立成功
- 心跳机制正常工作 (30秒间隔)
- 连接超时检测有效 (5分钟)
- 多客户端连接管理正确
- 连接断开时资源正确释放
- 无内存泄漏

**依赖关系:** Task 3 (需要 token 验证)

---

### Task 5: HTTP API 与集成测试

**目标:** 实现 HTTP 路由、登录端点、健康检查，进行集成测试。

**具体步骤:**
1. 实现 `internal/api/routes.go`:
   - POST `/api/auth/login` - 微信登录
   - GET `/api/health` - 健康检查
   - GET `/ws` - WebSocket 升级端点
2. 实现 `cmd/server/main.go`:
   - HTTP 服务器启动
   - 优雅关闭处理
   - 信号捕获
3. 编写集成测试:
   - 测试登录流程
   - 测试 WebSocket 连接
   - 测试心跳机制
   - 测试连接超时
4. 创建启动脚本和配置示例
5. 编写 README 和快速开始指南

**验收标准:**
- HTTP 服务器正常启动和关闭
- 登录端点返回正确的 token
- WebSocket 端点可正常连接
- 所有集成测试通过
- 项目可独立运行

**依赖关系:** Task 4 (需要 WebSocket 服务器)

---

## 技术决策

| 决策项 | 选择 | 理由 |
|--------|------|------|
| 数据库 | MySQL | 关系型数据，支持事务，生产环境成熟 |
| WebSocket 框架 | gorilla/websocket | 业界标准，性能好，维护活跃 |
| 认证方案 | JWT (HS256) | 无状态，适合分布式，微信登录集成简单 |
| 连接管理 | 标准连接池 | 无 Redis，简化架构，足以支持初期规模 |
| 心跳策略 | 30秒 ping + 5分钟超时 | 平衡网络开销和连接稳定性 |
| Token 过期 | 24小时 | 安全性和用户体验的平衡 |
| 错误处理 | 分层处理 + 重连 | 提高系统可靠性 |

---

## 风险和缓解

| 风险 | 影响 | 缓解方案 |
|------|------|---------|
| 微信 API 调用失败 | 用户无法登录 | 实现重试机制、错误日志、降级方案 |
| 数据库连接泄漏 | 内存溢出、服务崩溃 | 连接池配置合理、定期监控、连接超时 |
| WebSocket 连接大量断开 | 用户体验差 | 心跳机制、自动重连、连接恢复 |
| 并发连接数过多 | 服务器资源耗尽 | 连接池限制、负载均衡、监控告警 |
| Token 泄露 | 安全风险 | HTTPS 传输、短期过期、刷新机制 |
| 数据库性能下降 | 响应延迟 | 索引优化、查询优化、监控 |

---

## 验收标准

### 功能验收

- [ ] Go 项目编译运行正常
  - `go build ./cmd/server` 成功
  - 可执行文件正常启动

- [ ] WebSocket 服务器接受客户端连接
  - 客户端可成功连接到 `/ws` 端点
  - 连接建立后可接收心跳消息
  - 连接断开时资源正确释放

- [ ] 微信登录 API 集成完成
  - POST `/api/auth/login` 接收微信 code
  - 成功调用微信 API 获取 openid
  - 返回有效的 JWT token

- [ ] 用户数据持久化存储
  - 用户信息正确存储到 MySQL
  - 可正确查询和更新用户数据
  - 数据一致性保证

### 性能验收

- [ ] 心跳机制正常工作
  - 服务器每 30 秒发送一次 ping
  - 客户端正确响应 pong
  - 5 分钟无响应自动断开

- [ ] 连接管理稳定
  - 支持至少 100 并发连接
  - 无内存泄漏
  - 连接池正确管理

### 代码质量

- [ ] 代码结构清晰，符合 Go 最佳实践
- [ ] 错误处理完善，有适当的日志
- [ ] 集成测试覆盖主要流程
- [ ] 文档完整，包括 README 和 API 文档

---

## 执行顺序

```
Task 1: 项目初始化
    ↓
Task 2: 数据库设计与连接池
    ↓
Task 3: JWT 认证与微信登录
    ↓
Task 4: WebSocket 服务器
    ↓
Task 5: HTTP API 与集成测试
```

每个任务完成后进行验收，确保满足验收标准后再进行下一个任务。
