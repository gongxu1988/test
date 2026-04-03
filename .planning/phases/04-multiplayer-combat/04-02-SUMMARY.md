---
phase: 04-multiplayer-combat
plan: 02
subsystem: game-engine
tags: [frame-sync, websocket, game-session, goroutine, ring-buffer]

requires:
  - phase: 02-game-room-management
    provides: "Room CRUD, RoomService, WebSocket Hub/Client/Broadcaster"
  - phase: 04-multiplayer-combat-01
    provides: "定点数数学模块, 游戏类型定义, 输入管理器"
provides:
  - "GameSession 15fps 帧循环引擎 (收集输入/帧号分配/广播帧数据)"
  - "GameManager 管理活跃游戏会话 (启动/停止/输入路由)"
  - "FrameBuffer 150帧环形缓冲 (掉线重连恢复)"
  - "PlayerInput 输入验证和 clamp"
  - "WebSocket frame_input/player_dead 消息路由到 GameSession"
  - "POST /api/rooms/{id}/start 游戏开始 API"
  - "LoginResponse 包含 UserID 字段"
affects: [04-multiplayer-combat-03, 04-multiplayer-combat-04, 04-multiplayer-combat-05]

tech-stack:
  added: []
  patterns: ["帧循环 time.Ticker 66ms", "broadcastFn 注入解耦 game/ws 包", "环形缓冲固定内存", "服务端 PlayerID 强制覆盖防伪造"]

key-files:
  created:
    - backend/internal/game/input.go
    - backend/internal/game/frame.go
    - backend/internal/game/session.go
    - backend/internal/game/manager.go
    - backend/internal/game/session_test.go
  modified:
    - backend/internal/ws/hub.go
    - backend/internal/ws/client.go
    - backend/internal/ws/handler.go
    - backend/internal/ws/broadcaster.go
    - backend/internal/api/room.go
    - backend/internal/api/routes.go
    - backend/internal/db/room.go

key-decisions:
  - "broadcastFn 函数注入解耦 game 包与 ws 包，GameSession 不直接依赖 WebSocket"
  - "服务端强制覆盖 PlayerID 防止客户端伪造身份"
  - "GameManager 在 RegisterRoutes 中初始化并注入 Hub"
  - "WebSocket handler 查询 userID 以支持游戏消息路由"

patterns-established:
  - "broadcastFn 注入: game 包通过函数参数接收广播能力，不直接 import ws 包"
  - "消息路由: Hub.HandleMessage 按 type 字段分发到不同处理器"
  - "服务端身份验证: 所有游戏消息的 PlayerID 由服务端从 client.userID 设置"

requirements-completed: [REQ-08, REQ-09]

duration: 6min
completed: 2026-04-03
---

# Phase 04 Plan 02: 服务端帧同步引擎 Summary

**GameSession 以 15fps (66ms ticker) 驱动帧循环，收集玩家输入并广播帧数据，通过 broadcastFn 注入解耦 game/ws 包，WebSocket 路由 frame_input 到对应 session**

## Performance

- **Duration:** 6 min
- **Started:** 2026-04-03T10:03:11Z
- **Completed:** 2026-04-03T10:09:33Z
- **Tasks:** 2
- **Files modified:** 12

## Accomplishments
- GameSession 帧循环引擎：15fps ticker 驱动，输入收集→帧号分配→广播帧数据→2700帧超时 game_over
- FrameBuffer 环形缓冲：固定 150 帧内存，支持 GetFramesSince 掉线重连恢复
- WebSocket 消息路由：Hub.HandleMessage 按 type 分发 frame_input/player_dead 到 GameManager
- POST /api/rooms/{id}/start API：验证房间状态→获取玩家列表→创建 GameSession→广播 game_start
- 6 个单元测试全部通过（TDD: session 生命周期、帧循环、超时、缓冲、输入验证）

## Task Commits

Each task was committed atomically:

1. **Task 1: 帧同步核心 — GameSession + GameManager + 数据结构** - `28d0a46` (feat, TDD)
2. **Task 2: WebSocket 游戏消息路由 + 游戏开始 API** - `975b575` (feat)

## Files Created/Modified
- `backend/internal/game/input.go` - PlayerInput 数据结构 + Validate 方法（clamp + action 过滤）
- `backend/internal/game/frame.go` - FrameData 结构 + FrameBuffer 环形缓冲（150帧）
- `backend/internal/game/session.go` - GameSession 帧循环引擎（15fps ticker, 倒计时, 2700帧超时）
- `backend/internal/game/manager.go` - GameManager 管理活跃会话（启动/停止/输入路由/重连）
- `backend/internal/game/session_test.go` - 6个单元测试覆盖核心功能
- `backend/internal/ws/hub.go` - 添加 gameManager + HandleMessage 消息路由
- `backend/internal/ws/client.go` - 添加 userID/roomID 字段 + getter/setter
- `backend/internal/ws/handler.go` - WebSocket 连接时查询 userID
- `backend/internal/ws/broadcaster.go` - 添加 BroadcastGameEvent 通用方法
- `backend/internal/api/room.go` - 添加 HandleStartGame handler
- `backend/internal/api/routes.go` - GameManager 初始化 + 路由注册 + LoginResponse 添加 UserID
- `backend/internal/db/room.go` - 添加 GetRoomPlayerIDs + 修复 tx.Commit() 编译错误

## Decisions Made
- broadcastFn 函数注入解耦 game 包与 ws 包，避免循环依赖
- 服务端强制覆盖 client 消息中的 PlayerID，防止伪造
- GameManager 在 RegisterRoutes 中创建并注入 Hub，简化初始化流程
- WebSocket handler 增加 userID 查询，为游戏消息路由提供身份信息

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] 修复 db/room.go 预存编译错误**
- **Found during:** Task 1 (构建验证)
- **Issue:** `tx.Commit().Error` 语法不兼容 database/sql（gorm 风格误用），以及未使用的 import
- **Fix:** 改为 `tx.Commit()`，移除未使用的 `database/sql` 和 `time` import
- **Files modified:** backend/internal/db/room.go
- **Verification:** `go build ./cmd/server` 编译成功
- **Committed in:** 28d0a46 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Pre-existing compilation error prevented build verification. Fix was minimal and necessary.

## Issues Encountered
- db 包测试因无数据库连接而 panic —— 预存问题，不影响本次 game 包测试

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- 服务端帧同步引擎完整就绪，客户端可通过 WebSocket 发送 frame_input 参与帧循环
- POST /api/rooms/{id}/start 可触发游戏开始
- 后续 04-03 客户端游戏逻辑可对接 frame_data 消息驱动本地模拟
- 后续 04-05 集成测试可验证端到端帧同步流程

---
*Phase: 04-multiplayer-combat*
*Completed: 2026-04-03*
