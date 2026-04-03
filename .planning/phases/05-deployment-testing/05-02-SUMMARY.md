---
phase: 05-deployment-testing
plan: 02
subsystem: infra
tags: [wechat-minigame, cocos-creator, environment-config, cloud-hosting]

requires:
  - phase: 03-frontend-ui
    provides: HttpManager 单例 + request/getBaseUrl 基础设施
provides:
  - ServerConfig 环境检测模块（wx 全局变量区分生产/开发）
  - HttpManager 启动自动初始化 baseUrl（无需手动 setBaseUrl）
affects: [05-deployment-testing]

tech-stack:
  added: []
  patterns: [环境检测通过 wx 全局变量, const 对象导出配置模式]

key-files:
  created: [frontend/assets/scripts/config/ServerConfig.ts]
  modified: [frontend/assets/scripts/managers/HttpManager.ts]

key-decisions:
  - "复用 AuthManager 的 wx 检测模式判断微信小游戏环境"
  - "域名使用占位符 REPLACE_WITH_CLOUD_DOMAIN，用户部署时替换"

patterns-established:
  - "ServerConfig const 对象导出: 环境配置集中管理"
  - "wx 全局变量检测: 统一微信环境判断方式"

requirements-completed: [REQ-10]

duration: 1min
completed: 2026-04-03
---

# Phase 05 Plan 02: 前端部署配置 Summary

**ServerConfig 环境检测模块通过 wx 全局变量自动切换云托管 HTTPS 域名与 localhost 开发地址，HttpManager 启动时自动初始化 baseUrl**

## Performance

- **Duration:** 1 min
- **Started:** 2026-04-03T10:55:22Z
- **Completed:** 2026-04-03T10:56:14Z
- **Tasks:** 1
- **Files modified:** 2

## Accomplishments
- 创建 ServerConfig 环境配置模块，通过 `(window as any).wx` 检测微信小游戏环境
- HttpManager onLoad 自动调用 `ServerConfig.getApiUrl()` 设置 _baseUrl
- 生产环境自动使用云托管 HTTPS 域名，开发环境使用 `http://localhost:8080`
- 现有 WebSocket URL 推导（`baseUrl.replace(/^http/, 'ws')`）自动适配 HTTPS→WSS

## Task Commits

Each task was committed atomically:

1. **Task 1: ServerConfig 环境检测 + HttpManager baseUrl 自动初始化** - `49b836a` (feat)

**Plan metadata:** pending (docs: complete plan)

## Files Created/Modified
- `frontend/assets/scripts/config/ServerConfig.ts` - 环境检测配置模块（PROD_API_URL / DEV_API_URL / getApiUrl）
- `frontend/assets/scripts/managers/HttpManager.ts` - 添加 ServerConfig import 和 onLoad 自动初始化 baseUrl

## Decisions Made
- 复用 AuthManager 中的 `(window as any).wx` 检测模式，保持项目一致性
- 域名使用 `REPLACE_WITH_CLOUD_DOMAIN` 占位符，用户部署时手动替换为实际云托管环境 ID
- 采用 GameConfig.ts 的 `as const` 导出模式，保持配置模块风格统一

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
部署时需将 `ServerConfig.PROD_API_URL` 中的 `REPLACE_WITH_CLOUD_DOMAIN` 替换为实际微信云托管环境 ID。

## Next Phase Readiness
- 前端环境配置就绪，部署到微信小游戏后自动连接云托管后端
- WebSocket URL 自动从 HTTPS 推导为 WSS 协议
- 本地开发保持 localhost:8080 兼容

---
*Phase: 05-deployment-testing*
*Completed: 2026-04-03*
