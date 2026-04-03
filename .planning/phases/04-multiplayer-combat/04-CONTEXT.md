# Phase 4: 多人对战机制 - Context

**Gathered:** 2026-04-03
**Status:** Ready for planning

<domain>
## Phase Boundary

实现 2-4 人实时动作对战的核心机制：帧同步架构、玩家输入收集与转发、游戏状态确定性模拟、战斗系统（近战攻击/闪避/格挡）、胜负判定和结果通知。不包含角色选择系统、道具系统、排行榜（属于后续里程碑）。

</domain>

<decisions>
## Implementation Decisions

### 游戏类型
- **D-01:** 实时动作对战游戏，塞尔达旷野之息战斗风格
- **D-02:** 2-4 人同场对战，俯视角或 2.5D 视角

### 同步架构
- **D-03:** 帧同步（Lockstep）架构
- **D-04:** 服务端角色：接收所有客户端输入 → 按帧号打包 → 广播给所有客户端
- **D-05:** 客户端角色：收集本地输入 → 发送服务端 → 接收帧数据 → 确定性模拟执行
- **D-06:** 逻辑帧率 15 fps（每帧 66ms），渲染帧率独立（Cocos Creator 默认 60fps）
- **D-07:** 服务端不做游戏逻辑计算，只负责输入收集、帧号分配和广播转发

### 战斗系统
- **D-08:** 近战为主的战斗系统：挥砍/劈砍 + 闪避/翻滚 + 格挡/盾反
- **D-09:** 攻击判定基于碰撞检测（hitbox/hurtbox 模式）
- **D-10:** 闪避/翻滚期间有无敌帧（i-frame）
- **D-11:** 格挡可减少伤害，盾反（完美格挡时机）可反弹并造成硬直

### 玩家输入
- **D-12:** 输入类型：移动方向（虚拟摇杆）、攻击、闪避、格挡
- **D-13:** 每帧输入数据结构：{ frameId, playerId, moveX, moveY, actions: [attack|dodge|block] }
- **D-14:** 客户端输入预测 + 服务端帧确认的方式减少延迟感

### 胜负条件
- **D-15:** 胜负判定：最后存活者获胜
- **D-16:** 时间限制：3 分钟（180 秒 = 2700 逻辑帧 @ 15fps）
- **D-17:** 超时规则：时间到仍有多人存活时，血量最多者获胜；血量相同则平局
- **D-18:** 玩家 HP 归零时判定死亡，死亡后变为观战者

### 游戏流程
- **D-19:** 房间所有者点击"开始游戏"→ 房间状态 waiting→playing → 所有客户端加载战斗场景
- **D-20:** 倒计时 3-2-1 → 游戏开始 → 帧同步运行 → 游戏结束 → 结算画面
- **D-21:** 结算画面显示：胜者、排名、各玩家伤害统计

### Claude's Discretion
- 角色移动速度、攻击伤害等具体数值平衡
- hitbox/hurtbox 的具体大小和持续帧数
- 无敌帧的具体帧数
- 掉线重连的具体实现策略
- 战斗场景的地图大小和边界处理
- 确定性随机数生成器的种子分发方式

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### 后端 WebSocket 基础
- `.planning/phases/01-backend-infrastructure/01-CONTEXT.md` — WebSocket 连接管理、心跳、Token 认证
- `backend/internal/ws/hub.go` — Hub 广播机制实现
- `backend/internal/ws/client.go` — 客户端消息读写循环
- `backend/internal/ws/broadcaster.go` — 房间事件广播

### 房间管理
- `.planning/phases/02-game-room-management/02-CONTEXT.md` — 房间状态机、API 端点
- `backend/internal/db/room.go` — RoomService 实现（状态更新、玩家管理）

### 前端 WebSocket
- `frontend/assets/scripts/managers/WebSocketManager.ts` — WebSocket 连接和事件分发
- `frontend/assets/scripts/models/ApiTypes.ts` — 数据类型定义

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `WebSocketManager.ts`：已实现消息收发、事件分发，可扩展用于帧同步数据传输
- `Hub` + `RoomBroadcaster`：已实现房间级消息广播，需扩展为逻辑帧广播
- `Room.Status`：waiting/playing/finished 状态机已实现

### Established Patterns
- WebSocket 消息格式：`{ "type": "event_type", "timestamp": "...", "data": {...} }`
- 管理器单例模式：`director.addPersistRootNode` 跨场景持久化
- Go 并发：`sync.RWMutex` 保护共享状态

### Integration Points
- 房间状态 `waiting→playing`：触发游戏开始，需通知所有客户端加载战斗场景
- WebSocket 广播通道：复用现有 Hub 的消息广播路径，扩展帧同步协议
- 前端场景跳转：`SceneManager.ts` 从 RoomDetail 跳转到 BattleScene

</code_context>

<specifics>
## Specific Ideas

- 战斗风格参考塞尔达旷野之息的近战循环：攻击-闪避-格挡的石头剪刀布博弈
- 帧同步确保所有客户端看到完全相同的游戏画面
- 需要确定性物理/碰撞（避免浮点数差异导致不同步）

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 04-multiplayer-combat*
*Context gathered: 2026-04-03*
