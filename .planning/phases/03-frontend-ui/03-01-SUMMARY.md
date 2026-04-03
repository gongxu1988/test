---
phase: 03-frontend-ui
plan: 01
subsystem: ui
tags: [cocos-creator, typescript, wechat-minigame, websocket, xhr]

requires:
  - phase: 02-backend-api
    provides: REST API endpoints and WebSocket handler for room management

provides:
  - TypeScript data models matching backend API JSON contract
  - HTTP client (XMLHttpRequest) with JWT Bearer token auth
  - WeChat login flow (wx.login → POST /api/auth/login → JWT)
  - WebSocket manager with URL query param token and auto-reconnect
  - Scene manager with fade/slide transitions using cc.tween
  - Toast and LoadingOverlay common UI components
  - TimeUtil for Chinese relative time formatting

affects: [03-frontend-ui]

tech-stack:
  added: [cocos-creator-3.x, typescript]
  patterns: [singleton-persist-root-node, xhr-http-client, url-param-ws-token]

key-files:
  created:
    - frontend/tsconfig.json
    - frontend/assets/scripts/models/ApiTypes.ts
    - frontend/assets/scripts/utils/TimeUtil.ts
    - frontend/assets/scripts/managers/HttpManager.ts
    - frontend/assets/scripts/managers/AuthManager.ts
    - frontend/assets/scripts/managers/WebSocketManager.ts
    - frontend/assets/scripts/managers/SceneManager.ts
    - frontend/assets/scripts/ui/common/ToastManager.ts
    - frontend/assets/scripts/ui/common/LoadingOverlay.ts
  modified: []

key-decisions:
  - "All managers use Cocos Creator singleton pattern with director.addPersistRootNode for cross-scene persistence"
  - "HTTP layer uses XMLHttpRequest (not fetch) for WeChat mini game compatibility"
  - "WebSocket token passed via URL query param to avoid WeChat header restrictions"

patterns-established:
  - "Singleton Manager: @ccclass decorator + static _instance + onLoad guard + addPersistRootNode"
  - "HTTP Request: XMLHttpRequest with Promise wrapper, auto Bearer token, 5s timeout"
  - "WebSocket: URL query param token, JSON event dispatch, exponential backoff reconnect (max 3)"

requirements-completed: [REQ-06, REQ-07]

duration: 2min
completed: 2026-04-03
---

# Phase 3 Plan 1: 前端基础架构 Summary

**Cocos Creator 3.x 前端基础架构：TypeScript 数据模型、4 个核心管理器单例（HTTP/Auth/WebSocket/Scene）和 2 个通用 UI 组件（Toast/LoadingOverlay），全部使用 XMLHttpRequest 和 persistRootNode 模式**

## Performance

- **Duration:** 2 min
- **Started:** 2026-04-03T08:05:53Z
- **Completed:** 2026-04-03T08:08:08Z
- **Tasks:** 2
- **Files modified:** 9

## Accomplishments
- TypeScript 接口定义与后端 Go JSON 标签完全一致（RoomResponse、LoginRequest/Response、ErrorResponse、RoomEvent）
- 基于 XMLHttpRequest 的 HTTP 客户端，自动携带 JWT Bearer token，5s 超时
- 微信登录完整流程：wx.login → code → POST /api/auth/login → token 存储
- WebSocket 管理器支持 URL query param token 传递和指数退避重连（最多 3 次）
- 场景管理器支持淡入淡出和滑动两种转场动画
- Toast 和 LoadingOverlay 通用 UI 组件就绪

## Task Commits

Each task was committed atomically:

1. **Task 1: 创建项目结构、TypeScript 数据模型和工具函数** - `ab46b09` (feat)
2. **Task 2: 实现核心管理器单例和通用 UI 组件** - `f3810b2` (feat)

## Files Created/Modified
- `frontend/tsconfig.json` - Cocos Creator 3.x TypeScript 配置（ES2015 target）
- `frontend/assets/scripts/models/ApiTypes.ts` - 所有 API 请求/响应类型定义和 RoomStatus 枚举
- `frontend/assets/scripts/utils/TimeUtil.ts` - 中文相对时间格式化工具（刚刚、N分钟前、N小时前）
- `frontend/assets/scripts/managers/HttpManager.ts` - 基于 XMLHttpRequest 的 HTTP 客户端单例
- `frontend/assets/scripts/managers/AuthManager.ts` - 微信登录和 JWT Token 管理单例
- `frontend/assets/scripts/managers/WebSocketManager.ts` - WebSocket 连接和事件分发单例
- `frontend/assets/scripts/managers/SceneManager.ts` - 场景切换和转场动画单例
- `frontend/assets/scripts/ui/common/ToastManager.ts` - Toast 消息提示组件
- `frontend/assets/scripts/ui/common/LoadingOverlay.ts` - 全屏加载遮罩组件

## Decisions Made
- All managers use Cocos Creator singleton pattern with `director.addPersistRootNode` for cross-scene persistence
- HTTP layer uses `XMLHttpRequest` (not `fetch`) for WeChat mini game compatibility
- WebSocket token passed via URL query param (`?token=xxx`) to avoid WeChat header restrictions
- Toast default duration: 2s, success: 1.5s, error: 2s (per UI-SPEC Section 7)
- Loading spinner uses `tween.by(1.0, { angle: -360 }).repeatForever()` animation

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Known Stubs
None - all components are fully functional infrastructure modules.

## Next Phase Readiness
- 前端基础设施层完整就绪，可供后续计划（登录页、大厅页、房间详情页）使用
- HttpManager、AuthManager、WebSocketManager、SceneManager 已作为单例可用
- ToastManager 和 LoadingOverlay 可在任何场景中调用

## Self-Check: PASSED

---
*Phase: 03-frontend-ui*
*Completed: 2026-04-03*
