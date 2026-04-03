---
phase: 1
title: 后端基础架构
created: 2026-04-03
---

# Phase 1 Context: 后端基础架构

## 决策

### 数据库
- **选择**: MySQL
- **缓存**: 无 Redis（直接查询数据库）
- **理由**: 简化架构，降低部署复杂度

### WebSocket 通信
- **框架**: gorilla/websocket
- **理由**: 功能完整，社区成熟，易于集成

### 用户数据存储
- **范围**: 仅基本信息
  - openid（微信唯一标识）
  - 昵称（nickname）
  - 头像（avatar）
- **理由**: MVP 阶段最小化数据模型，后续可扩展

### 连接管理（标准做法）
- **心跳检测**: 30 秒间隔
- **重连超时**: 5 分钟后清理会话
- **Token 认证**: 每次 WebSocket 连接时验证
- **Token 有效期**: 24 小时
- **并发连接**: 同一用户仅允许一个活跃连接

### 功能范围
- **包含**: 用户登录、认证、连接管理
- **不包含**: 视频通话、Redis 缓存

## 规范

### 项目结构
```
backend/
├── main.go
├── config/
├── handlers/
├── models/
├── services/
├── middleware/
└── utils/
```

### 技术栈
- Go 1.19+
- gorilla/websocket
- MySQL 驱动
- 微信 SDK

## 下游影响

- **Phase 2** 依赖此阶段的 WebSocket 服务器和用户认证
- **Phase 3** 前端需要连接到此阶段的 WebSocket 端点
- **Phase 4** 游戏状态同步基于此阶段的连接管理

## 规范引用

- 无外部规范文档（标准 Go 最佳实践）
