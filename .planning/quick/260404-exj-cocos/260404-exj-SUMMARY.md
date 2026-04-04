# Quick Task 260404-exj Summary

**Date:** 2026-04-04
**Status:** Completed
**Description:** 接入不依赖 Cocos 构建产物的原生微信小游戏运行时链路
**Primary Commit:** `1243f1e`

## 完成内容

- 将 [game.js](/Users/gongxu/work/claude/frontend/game.js) 从占位壳替换为真实启动入口，直接加载 `frontend/runtime/` 下的原生小游戏 JS runtime
- 新增纯 JS 运行时模块，当前默认走云托管公网地址直连链路（HTTP + WebSocket），覆盖健康检查、微信登录、后端登录、房间列表拉取、WebSocket 连接与 `runtime_ping` 回显验证
- 已写入默认云调用配置：`envId=prod-2g7hirs35f17b2dc`，`service=golang-sw1s`
- 已调整优先级：运行时默认直连云托管公网地址，不自动回退本地地址
- 为后端房间相关 REST API 增加 Bearer Token 鉴权中间件，保证小游戏登录后能继续走创建/加入/离开/开始游戏链路

## 调试入口

- `GameGlobal.__MINI_RUNTIME__.snapshot()`：查看当前 runtime 状态
- `GameGlobal.__MINI_RUNTIME__.refreshRooms()`：手动刷新房间列表
- `GameGlobal.__MINI_RUNTIME__.createRoom('测试房间', 2)`：创建房间
- `GameGlobal.__MINI_RUNTIME__.joinRoom(roomId)`：加入房间
- `GameGlobal.__MINI_RUNTIME__.setCloudContainerConfig(envId, serviceName)`：配置云调用环境 ID 与服务名
- `GameGlobal.__MINI_RUNTIME__.setApiBaseUrl('http://127.0.0.1:8080')`：覆盖 API 地址

## 当前默认云配置

- `envId`: `prod-2g7hirs35f17b2dc`
- `service`: `golang-sw1s`
- `http`: `https://golang-sw1s-241887-4-1418847508.sh.run.tcloudbase.com`
- `ws`: `wss://golang-sw1s-prod-2g7hirs35f17b2dc-1418847508.ap-shanghai.run.wxcloudrun.com`

## 验证

- `node -c frontend/game.js && node -c frontend/runtime/config.js && node -c frontend/runtime/http.js && node -c frontend/runtime/socket.js && node -c frontend/runtime/app.js`
- `cd backend && go test ./internal/api ./internal/ws ./internal/auth`

## 限制

- 当前链路是“原生小游戏 runtime”，不是 Cocos 场景渲染链
- `assets/scripts/**/*.ts` 仍未直接进入小游戏执行路径；如果你后面要把现有 UI/战斗逻辑也接进来，需要再做一层脱离 `cc` 的运行时适配或改造
