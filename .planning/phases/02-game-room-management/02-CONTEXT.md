---
phase: 2
title: 游戏房间管理
created: 2026-04-03
---

# Phase 2 Context: 游戏房间管理

## 决策

### 房间数据模型
- **字段**: id, name, owner_id, max_players, current_players, status, created_at, updated_at
- **理由**: 支持房间基本信息和状态跟踪

### 房间状态
- **状态值**: waiting（等待中）、playing（游戏中）、finished（已结束）
- **理由**: 简化状态机，支持房间生命周期管理

### 玩家加入限制
- **最大玩家数**: 2-4 人（标准多人游戏）
- **满员处理**: 拒绝加入，返回错误
- **理由**: 平衡游戏体验和服务器负载

### 房间列表查询
- **过滤**: 按状态（仅显示 waiting 状态）
- **排序**: 按创建时间倒序（最新优先）
- **分页**: 支持分页查询
- **理由**: 用户优先看到最新可加入的房间

### 房间清理策略
- **自动清理**: 游戏结束 1 小时后删除房间
- **手动清理**: 房间所有者可主动删除
- **理由**: 防止数据库积累，保持性能

### 房间与 WebSocket 连接
- **映射**: 房间内所有玩家通过 WebSocket 连接到同一房间
- **消息广播**: 房间内消息广播给所有连接的玩家
- **理由**: 利用 Phase 1 的 WebSocket 基础实现实时同步

## 规范

### 数据库表
```sql
CREATE TABLE rooms (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  owner_id BIGINT NOT NULL,
  max_players INT DEFAULT 2,
  status VARCHAR(20) DEFAULT 'waiting',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id)
);

CREATE TABLE room_players (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  room_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE KEY (room_id, user_id)
);
```

### HTTP API 端点
- `POST /api/rooms` — 创建房间
- `GET /api/rooms` — 列表查询
- `GET /api/rooms/{id}` — 房间详情
- `POST /api/rooms/{id}/join` — 加入房间
- `POST /api/rooms/{id}/leave` — 离开房间
- `DELETE /api/rooms/{id}` — 删除房间（仅所有者）

### WebSocket 消息
- `room:join` — 玩家加入房间
- `room:leave` — 玩家离开房间
- `room:update` — 房间状态更新
- `room:list` — 房间列表更新

## 下游影响

- **Phase 3** 前端需要调用房间 API 和 WebSocket 消息
- **Phase 4** 游戏机制基于房间状态和玩家连接
- **Phase 5** 部署需要数据库迁移脚本

## 规范引用

- 无外部规范文档（标准做法）
