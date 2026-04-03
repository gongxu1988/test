---
phase: 04-multiplayer-combat
plan: 01
subsystem: game-engine
tags: [fixed-point, deterministic, frame-sync, websocket, typescript]

requires:
  - phase: 03-frontend-ui
    provides: WebSocketManager component, ApiTypes base types
provides:
  - "FixedPoint.ts — 定点数基础运算（FP_SCALE=1000, fpMul, fpDiv, fpDistance）"
  - "FPVec2.ts — 定点数二维向量类"
  - "DeterministicRNG.ts — Mulberry32 确定性随机数生成器"
  - "GameConfig.ts — 所有游戏数值常量（HP、速度、攻击帧数据、地图尺寸）"
  - "InputManager.ts — 单例输入状态收集器"
  - "GameEventType + 8 个游戏数据接口（PlayerInput, FrameData, GameStartData 等）"
  - "WebSocketManager.send() + isConnected getter"
affects: [04-multiplayer-combat]

tech-stack:
  added: []
  patterns: [fixed-point-arithmetic, deterministic-simulation, singleton-input-manager]

key-files:
  created:
    - frontend/assets/scripts/math/FixedPoint.ts
    - frontend/assets/scripts/math/FPVec2.ts
    - frontend/assets/scripts/math/DeterministicRNG.ts
    - frontend/assets/scripts/game/GameConfig.ts
    - frontend/assets/scripts/game/InputManager.ts
  modified:
    - frontend/assets/scripts/models/ApiTypes.ts
    - frontend/assets/scripts/managers/WebSocketManager.ts

key-decisions:
  - "定点数缩放因子选择 1000（整数运算 + | 0 截断保证跨平台一致性）"
  - "距离计算使用八边形近似（max + 0.414*min）避免浮点 sqrt"
  - "WebSocketManager onmessage 移除 RoomEvent 类型断言，改用 any 支持 RoomEvent/GameEvent 双消息类型"

patterns-established:
  - "Fixed-point pattern: 所有游戏逻辑数值用 fpFromInt() 初始化，运算用 fpMul/fpDiv + | 0 截断"
  - "Input bridge pattern: InputManager 单例收集 UI 输入，FrameSyncManager 每帧消费"

requirements-completed: [REQ-08, REQ-09]

duration: 2min
completed: 2026-04-03
---

# Phase 04 Plan 01: Protocol Foundation Summary

**定点数数学模块 + 帧同步消息类型契约 + 游戏配置常量 + 输入管理器，为多人对战系统提供确定性模拟基础**

## Performance

- **Duration:** 2 min
- **Started:** 2026-04-03T09:58:46Z
- **Completed:** 2026-04-03T10:00:39Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments
- 创建 3 个定点数数学模块（FixedPoint + FPVec2 + DeterministicRNG），纯整数运算保证跨平台确定性
- 定义完整帧同步协议类型（7 种 GameEventType + 8 个数据接口），建立前后端消息契约
- GameConfig 包含所有游戏数值常量（帧率/HP/攻击帧数据/地图尺寸/出生点），使用 fpFromInt 初始化
- WebSocketManager 新增 send() 和 isConnected，支持向服务端发送游戏消息

## Task Commits

Each task was committed atomically:

1. **Task 1: 定点数数学模块 — FixedPoint + FPVec2 + DeterministicRNG** - `df56840` (feat)
2. **Task 2: 游戏类型定义 + 配置常量 + 输入管理 + WebSocket send 扩展** - `1a72c82` (feat)

## Files Created/Modified
- `frontend/assets/scripts/math/FixedPoint.ts` - 定点数基础运算（FP_SCALE=1000, fpMul, fpDiv, fpDistance, fpClamp）
- `frontend/assets/scripts/math/FPVec2.ts` - 定点数二维向量类（add, sub, scale, normalize, clampLength）
- `frontend/assets/scripts/math/DeterministicRNG.ts` - Mulberry32 PRNG（next, nextInt, nextFP）
- `frontend/assets/scripts/game/GameConfig.ts` - 游戏数值常量（帧率、HP、攻击数据、地图、出生点）
- `frontend/assets/scripts/game/InputManager.ts` - 单例输入状态收集器（setMove, addAction, consumeActions）
- `frontend/assets/scripts/models/ApiTypes.ts` - 新增 GameEventType 联合类型 + 8 个游戏数据接口
- `frontend/assets/scripts/managers/WebSocketManager.ts` - 新增 send() + isConnected，移除 RoomEvent 类型断言

## Decisions Made
- 定点数缩放因子选择 1000，整数运算 + `| 0` 位截断保证跨平台一致性
- 距离计算使用八边形近似（max + 0.414*min）避免浮点 sqrt
- WebSocketManager onmessage 移除 RoomEvent 类型断言，改用 any 分发，支持 RoomEvent/GameEvent 双消息类型
- InputManager 采用单例模式而非 Cocos Component，因为输入收集不需要节点生命周期

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Known Stubs
None - all modules are fully functional with complete implementations.

## Next Phase Readiness
- 定点数数学模块可供 Plan 03（客户端逻辑 FrameSyncManager）直接 import
- GameEventType 和数据接口可供 Plan 02（服务端 Go 代码）对照实现
- GameConfig 常量可供 Plan 03/04 引用
- InputManager 可供 Plan 04（UI 虚拟摇杆/按钮）调用 setMove/addAction
- WebSocketManager.send() 可供 Plan 03 FrameSyncManager 发送帧输入

---
*Phase: 04-multiplayer-combat*
*Completed: 2026-04-03*
