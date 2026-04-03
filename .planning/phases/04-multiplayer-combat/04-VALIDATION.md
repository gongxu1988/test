---
phase: 4
slug: multiplayer-combat
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-03
---

# Phase 4 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | go test (backend) / Cocos Creator preview (frontend) |
| **Config file** | backend/go.mod (existing) |
| **Quick run command** | `cd backend && go test ./internal/game/... -v -count=1` |
| **Full suite command** | `cd backend && go test ./... -v -count=1` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd backend && go test ./internal/game/... -v -count=1`
- **After every plan wave:** Run `cd backend && go test ./... -v -count=1`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | REQ-08 | unit | `go test ./internal/game/...` | ❌ W0 | ⬜ pending |
| 04-01-02 | 01 | 1 | REQ-08 | unit | `go test ./internal/game/...` | ❌ W0 | ⬜ pending |
| 04-02-01 | 02 | 1 | REQ-08 | unit | `go test ./internal/game/...` | ❌ W0 | ⬜ pending |
| 04-02-02 | 02 | 1 | REQ-09 | unit | `go test ./internal/game/...` | ❌ W0 | ⬜ pending |
| 04-03-01 | 03 | 2 | REQ-09 | unit | `go test ./internal/game/...` | ❌ W0 | ⬜ pending |
| 04-04-01 | 04 | 2 | REQ-09 | manual | N/A (frontend UI) | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `backend/internal/game/` — game package directory structure
- [ ] `backend/internal/game/frame_test.go` — frame sync unit test stubs
- [ ] `backend/internal/game/combat_test.go` — combat system unit test stubs
- [ ] `backend/internal/game/fixedpoint_test.go` — fixed-point math unit test stubs

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| 前端战斗场景渲染 | REQ-08 | Cocos Creator 渲染需要微信开发者工具 | 在微信开发者工具中启动游戏，进入战斗场景，验证 HUD 布局 |
| 虚拟摇杆操作 | REQ-08 | 触摸输入需要真机或模拟器 | 在模拟器中测试摇杆移动和动作按钮响应 |
| 多人实时对战 | REQ-08, REQ-09 | 需要多客户端同时测试 | 打开多个微信开发者工具实例，创建房间并进行对战 |
| 结算画面展示 | REQ-09 | UI 渲染需要可视化验证 | 完成一局游戏，检查结算画面排名和统计数据 |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
