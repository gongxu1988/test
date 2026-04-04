---
quick_task: 260404-exj
description: 接入不依赖 Cocos 构建产物的原生微信小游戏运行时链路
created: 2026-04-04
status: ready
---

# Quick Task 260404-exj Plan

## Goal

让 `frontend/game.js` 不再依赖 Cocos 构建产物，而是直接加载一套可运行的原生微信小游戏 JS runtime，并打通到当前后端的真实接口链路。

## Tasks

### Task 1
- files: `frontend/game.js`, `frontend/runtime/config.js`, `frontend/runtime/http.js`, `frontend/runtime/socket.js`, `frontend/runtime/app.js`
- action: 新增原生小游戏 runtime，覆盖健康检查、微信登录、后端登录、房间列表拉取和 WebSocket 连接，并把 runtime 挂到 `GameGlobal.__MINI_RUNTIME__`
- verify: `node -c frontend/game.js && node -c frontend/runtime/config.js && node -c frontend/runtime/http.js && node -c frontend/runtime/socket.js && node -c frontend/runtime/app.js`
- done: `game.js` 直接加载原生 JS 链路，小游戏启动后可直连后端

### Task 2
- files: `backend/internal/api/auth_middleware.go`, `backend/internal/api/routes.go`, `backend/internal/api/room.go`
- action: 为房间相关受保护 REST API 增加 Bearer Token 鉴权中间件，避免原生小游戏 runtime 登录后无法继续走创建/加入/离开/开始游戏链路
- verify: `cd backend && go test ./internal/api ./internal/ws ./internal/auth`
- done: 登录后 token 可用于房间相关接口和 WebSocket 链路
