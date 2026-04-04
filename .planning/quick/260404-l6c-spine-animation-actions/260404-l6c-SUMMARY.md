# Quick Task 260404-l6c Summary

## Goal

完善原生微信小游戏运行时里的骨骼动作表现，让角色在战斗中具备明显的跑步、跳跃和武器攻击动作，并保持多人帧同步链路兼容。

## Delivered

- 扩展前后端动作白名单，新增 `jump` / `weapon` 帧输入透传，同时保留 `attack` / `dodge` / `block` 兼容。
- 前端 `PlayerEntity` 增加 `Jumping` 状态，并将 `weapon` 作为现有武器攻击状态机别名。
- 新的 `SpineRoleRenderer` 会根据远程骨骼资源实际动画名解析跑步、跳跃、武器动作，并在缺失别名时安全回退。
- 战斗 renderer 新增 `武` / `跃` 按钮与冷却 HUD，并在 Spine 不可用时继续提供基础圆形角色回退渲染。
- 提交 Spine canvas runtime vendor 文件，确保仓库内代码可直接运行。

## Verification

- `node --test frontend/runtime/native/player-entity.test.js frontend/runtime/native/combat-system.test.js frontend/runtime/native/spine-role.test.js frontend/runtime/renderer.test.js`
- `node --check frontend/runtime/config.js frontend/runtime/native/game-config.js frontend/runtime/native/player-entity.js frontend/runtime/native/combat-system.js frontend/runtime/native/spine-role.js frontend/runtime/renderer.js`
- `go test ./internal/game/...` (run in `backend/`)

## Commit

- Code: `71b92b8` `feat(runtime): add jump and weapon spine actions`

## Notes

- `jump` 和 `weapon` 已加入后端动作过滤白名单，因此多人对战下的帧数据不会再被服务器丢弃。
- 跳跃是轻量动作增强，只增加视觉跳跃弧线和横向位移，没有引入新的 Z 轴物理系统。
