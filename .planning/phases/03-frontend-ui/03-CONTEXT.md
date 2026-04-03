# Phase 3: 前端基础界面 - Context

**Gathered:** 2026-04-03
**Status:** Ready for planning

<domain>
## Phase Boundary

构建微信小游戏前端，包含登录界面、主屏幕（房间列表）和房间详情页。前端通过 REST API 和 WebSocket 连接 Phase 1/2 已完成的 Go 后端。不包含游戏对战画面（Phase 4）。

</domain>

<decisions>
## Implementation Decisions

### 渲染引擎
- **D-01:** 使用 Cocos Creator 3.x，TypeScript 作为开发语言
- **D-02:** 面向微信小游戏平台构建，遵循微信小游戏规范

### 视觉风格
- **D-03:** 卡通风格，清新明亮
- **D-04:** 蓝绿色调为主（天蓝 + 青绿主色，白色背景）
- **D-05:** 整体视觉轻松休闲，符合多人对战小游戏定位

### 登录界面
- **D-06:** 品牌欢迎页设计：游戏 Logo + 卡通插画背景 + 底部"微信登录"按钮
- **D-07:** 调用微信登录 API，获取 code 后通过 `POST /api/auth/login` 换取 JWT Token

### 页面导航
- **D-08:** 标准场景切换转场，登录 → 主页 → 房间详情
- **D-09:** 使用 Cocos Creator 场景管理器进行页面管理

### 房间列表
- **D-10:** 列表布局展示房间
- **D-11:** 每个房间卡片显示丰富信息：房间名称、房主头像 + 昵称、当前人数/最大人数、房间状态、创建时间、游戏模式标签
- **D-12:** 调用 `GET /api/rooms` 获取房间数据，支持分页加载
- **D-13:** 房间列表按创建时间倒序排列（继承 Phase 2 决策）

### 房间详情
- **D-14:** 显示房间完整信息和已加入玩家列表
- **D-15:** 提供"加入房间"操作按钮（`POST /api/rooms/{id}/join`）

### Claude's Discretion
- 加载状态和骨架屏的具体实现方式
- 按钮交互动效和反馈
- 错误提示的具体文案和样式
- 空房间列表的空状态插画设计
- 屏幕适配的具体实现细节

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

No external specs — requirements are fully captured in decisions above and the following project artifacts:

### 后端 API 接口
- `.planning/phases/02-game-room-management/02-CONTEXT.md` — 房间 API 端点定义、WebSocket 消息格式
- `backend/internal/api/routes.go` — HTTP 路由注册
- `backend/internal/api/room.go` — 房间 REST API 实现

### 后端认证
- `.planning/phases/01-backend-infrastructure/01-CONTEXT.md` — JWT 认证、WebSocket 连接管理决策
- `backend/internal/auth/wechat.go` — 微信登录 API 集成
- `backend/internal/auth/jwt.go` — JWT Token 生成和验证

### WebSocket 通信
- `backend/internal/ws/handler.go` — WebSocket 连接处理
- `backend/internal/ws/broadcaster.go` — 房间事件广播

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- 无前端代码，Phase 3 为全新搭建

### Established Patterns
- 后端 API 统一使用 JSON 请求/响应格式
- 错误响应格式统一：`{ "error": "message" }`
- WebSocket 消息格式：`{ "type": "event_type", "timestamp": "...", "data": {...} }`

### Integration Points
- `POST /api/auth/login` — 微信登录，请求体 `{ "code": "wx_auth_code" }`，返回 JWT Token
- `GET /api/rooms` — 房间列表，支持 status 过滤和分页参数
- `GET /api/rooms/{id}` — 房间详情
- `POST /api/rooms/{id}/join` — 加入房间
- `POST /api/rooms/{id}/leave` — 离开房间
- `GET /ws` — WebSocket 连接端点，需在 Header 中携带 JWT Token

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches within the established visual direction (卡通风、蓝绿色调、清新明亮)。

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 03-frontend-ui*
*Context gathered: 2026-04-03*
