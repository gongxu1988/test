---
phase: 04-multiplayer-combat
plan: 04
subsystem: ui
tags: [cocos-creator, virtual-joystick, hp-bar, damage-number, hud, battle-ui]

requires:
  - phase: 04-01
    provides: InputManager, GameConfig, FixedPoint math module
provides:
  - VirtualJoystick component outputting fixed-point direction to InputManager
  - ActionButton component for attack/dodge/block with cooldown
  - HPBar component with three-tier color coding and critical flash
  - DamageNumber component with float-up animation and auto-destroy
  - HUDController managing HP bars, timer, and damage numbers
affects: [04-05-integration, battle-scene]

tech-stack:
  added: []
  patterns: [touch-driven joystick with dead zone, reusable action button with configurable cooldown, HP bar color thresholds with flash animation, prefab-based damage number pooling]

key-files:
  created:
    - frontend/assets/scripts/ui/battle/VirtualJoystick.ts
    - frontend/assets/scripts/ui/battle/ActionButton.ts
    - frontend/assets/scripts/ui/battle/HPBar.ts
    - frontend/assets/scripts/ui/battle/DamageNumber.ts
    - frontend/assets/scripts/ui/battle/HUDController.ts
  modified: []

key-decisions:
  - "VirtualJoystick outputs [-1000,1000] fixed-point range matching InputManager.setMove contract"
  - "ActionButton uses single component class with @property actionType for all three button types"
  - "HPBar flash uses tween repeatForever with 0.5s period (2×0.25s) per UI-SPEC"
  - "DamageNumber uses Math.random for visual offset only (no determinism impact)"

patterns-established:
  - "Battle UI components follow @ccclass + @property pattern consistent with Phase 3"
  - "Touch input: TOUCH_START/MOVE/END with single-touch ID tracking"
  - "Cooldown: angle-based tween rotation on mask node"

requirements-completed: [REQ-08]

duration: 2min
completed: 2026-04-03
---

# Phase 04 Plan 04: Battle UI Components Summary

**虚拟摇杆 + 动作按钮 + HP 条 + 浮动伤害数字 + HUD 总控，构成完整战斗 UI 操作和反馈层**

## Performance

- **Duration:** 2 min
- **Started:** 2026-04-03T10:03:28Z
- **Completed:** 2026-04-03T10:05:17Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- VirtualJoystick 通过触摸操作输出 [-1000, 1000] 定点数方向到 InputManager
- ActionButton 支持攻击/闪避/格挡三种动作，格挡支持长按持续，带冷却蒙版和按压缩放反馈
- HPBar 实现三级变色（>30% accent, 15-30% warning, <15% critical 闪烁）
- DamageNumber 浮动伤害数字在受击点上方飘移 40px 后淡出并自动销毁
- HUDController 统一管理 HP 条映射、计时器倒计时和伤害数字生成

## Task Commits

Each task was committed atomically:

1. **Task 1: VirtualJoystick + ActionButton** - `a0ddb9c` (feat)
2. **Task 2: HPBar + DamageNumber + HUDController** - `f1996d5` (feat)

## Files Created/Modified
- `frontend/assets/scripts/ui/battle/VirtualJoystick.ts` - 虚拟摇杆组件，触摸驱动移动输入
- `frontend/assets/scripts/ui/battle/ActionButton.ts` - 可复用动作按钮，配置 actionType 区分攻击/闪避/格挡
- `frontend/assets/scripts/ui/battle/HPBar.ts` - HP 条组件，三段变色 + 低血量闪烁
- `frontend/assets/scripts/ui/battle/DamageNumber.ts` - 浮动伤害数字，向上飘移 + 淡出 + 自动销毁
- `frontend/assets/scripts/ui/battle/HUDController.ts` - 战斗 HUD 总控，管理 HP 条/计时器/伤害数字

## Decisions Made
- VirtualJoystick 输出 [-1000,1000] 定点数范围，与 InputManager.setMove 契约一致
- ActionButton 使用单一组件类 + @property actionType 配置三种按钮，避免重复代码
- HPBar 闪烁使用 tween repeatForever 周期 0.5s（2×0.25s），符合 UI-SPEC 要求
- DamageNumber 使用 Math.random 仅用于视觉水平偏移，不影响游戏逻辑确定性

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- 5 个战斗 UI 组件全部就绪，Plan 05 的 BattleController 可直接使用
- VirtualJoystick → InputManager.setMove() 链路已建立
- ActionButton → InputManager.addAction()/removeAction() 链路已建立
- HUDController.initHUD()/updateFrame()/showDamage() 接口供 BattleController 调用

## Self-Check: PASSED

---
*Phase: 04-multiplayer-combat*
*Completed: 2026-04-03*
