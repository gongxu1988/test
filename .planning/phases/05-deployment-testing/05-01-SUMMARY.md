---
phase: 05-deployment-testing
plan: 01
subsystem: infra
tags: [docker, wechat-cloud, config, health-check, alpine]

requires:
  - phase: 04-multiplayer-combat
    provides: "Go backend with game server, WebSocket, auth, DB layer"
provides:
  - "Secure env-based config loading (no hardcoded secrets)"
  - "MYSQL_ADDRESS host:port parsing for WeChat cloud"
  - "Startup validation for required config"
  - "Health check endpoint with DB connectivity probe"
  - "Multi-stage Dockerfile (golang:1.21-alpine → alpine)"
  - "WeChat cloud container.config.json"
affects: [05-deployment-testing]

tech-stack:
  added: [docker, alpine]
  patterns: [multi-stage-build, env-config-validation, health-check-db-probe]

key-files:
  created:
    - backend/Dockerfile
    - backend/.dockerignore
    - backend/container.config.json
  modified:
    - backend/internal/config/config.go
    - backend/internal/api/routes.go

key-decisions:
  - "parseDBAddress() supports both MYSQL_ADDRESS (host:port) and separate DB_HOST/DB_PORT for local/cloud compatibility"
  - "getEnvAny() allows multi-key env lookup (MYSQL_USERNAME vs DB_USER) for WeChat cloud adapter pattern"
  - "validate() uses log.Fatalf for fail-fast on missing required config at startup"
  - "Health check returns 503 degraded when DB ping fails, 200 ok when healthy"
  - "Container config: 0.25 CPU, 0.5GB RAM, fixed 1 instance (per D-01/D-02 decisions)"
  - "Asia/Shanghai timezone set in container to avoid 8-hour UTC offset"

patterns-established:
  - "Env config pattern: required vars validated at startup, non-sensitive vars have defaults"
  - "Multi-key env lookup: getEnvAny supports cloud-platform-specific var names with fallback"

requirements-completed: [REQ-10]

duration: 2min
completed: 2026-04-03
---

# Phase 05 Plan 01: Backend Container Deployment Prep Summary

**Secure env-based config (MYSQL_ADDRESS parsing + startup validation) + multi-stage Dockerfile + WeChat cloud container config (0.25CPU/0.5GB/1 instance)**

## Performance

- **Duration:** 2 min
- **Started:** 2026-04-03T10:55:18Z
- **Completed:** 2026-04-03T10:57:04Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Removed all hardcoded secrets from config.go (DB password, JWT secret, AppID, DB host)
- Added MYSQL_ADDRESS (host:port) parsing for WeChat cloud with DB_HOST/DB_PORT fallback
- Added startup validation — missing required config triggers immediate log.Fatalf
- Enhanced health check endpoint with database connectivity probe (503 on failure)
- Created multi-stage Dockerfile: golang:1.21-alpine builder → alpine runtime with Asia/Shanghai timezone
- Created container.config.json matching D-01/D-02 specs with database init SQLs

## Task Commits

Each task was committed atomically:

1. **Task 1: config.go 安全改造 + 健康检查增强** - `c2bc6fe` (feat)
2. **Task 2: Dockerfile + .dockerignore + container.config.json** - `2946f5b` (feat)

## Files Created/Modified
- `backend/internal/config/config.go` - Secure config loading with parseDBAddress(), getEnvAny(), validate()
- `backend/internal/api/routes.go` - HandleHealth enhanced with db.DB.Ping() probe
- `backend/Dockerfile` - Multi-stage build: golang:1.21-alpine → alpine, static binary, Asia/Shanghai TZ
- `backend/.dockerignore` - Excludes .git, .planning, frontend, markdown from build context
- `backend/container.config.json` - WeChat cloud config: 0.25 CPU, 0.5GB, 1 instance, DB init SQLs

## Decisions Made
- parseDBAddress() supports both MYSQL_ADDRESS (host:port) and separate DB_HOST/DB_PORT for local/cloud dual compatibility
- getEnvAny() allows multi-key env lookup (MYSQL_USERNAME vs DB_USER) as WeChat cloud adapter pattern
- validate() uses log.Fatalf for fail-fast — prevents running with incomplete config
- Health check returns 503 + `{"status":"degraded"}` when DB unreachable, enabling cloud platform auto-recovery
- Container fixed at 1 instance (per D-02: MVP phase, no auto-scaling complexity)
- Asia/Shanghai timezone in container prevents 8-hour UTC offset in timestamps

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required

**External services require manual configuration.** The plan's `user_setup` section specifies:
- Environment variables: MYSQL_ADDRESS, MYSQL_USERNAME, MYSQL_PASSWORD, JWT_SECRET, WECHAT_APP_ID, WECHAT_APP_SECRET
- Dashboard config: Create WeChat cloud service, configure server domains

## Known Stubs

None - all functionality is wired to environment variables with no placeholder data.

## Next Phase Readiness
- Backend is container-ready with secure config and health check
- Dockerfile builds static binary with zero external dependencies
- container.config.json ready for WeChat cloud deployment
- Requires environment variable configuration in WeChat cloud console before deployment

---
*Phase: 05-deployment-testing*
*Completed: 2026-04-03*
