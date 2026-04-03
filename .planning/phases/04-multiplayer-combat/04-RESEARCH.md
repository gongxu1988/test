# Phase 4: 多人对战机制 - Research

**Researched:** 2026-04-03
**Domain:** 帧同步实时对战 (Lockstep Real-time Combat)
**Confidence:** HIGH

## Summary

Phase 4 需要在现有 Go+WebSocket 后端和 Cocos Creator 3.x 前端之上构建完整的帧同步对战系统。核心技术挑战有三个：(1) 服务端帧收集与广播——Go 后端需要为每个游戏房间启动独立的帧同步循环，以 15fps 的节奏收集玩家输入并广播；(2) 客户端确定性模拟——所有游戏逻辑必须使用定点数运算，避免浮点数跨平台不一致导致的不同步；(3) 近战战斗系统——基于 hitbox/hurtbox 的碰撞检测和帧数据驱动的攻击/闪避/格挡循环。

现有代码已有良好的基础：`RoomBroadcaster` 实现了房间级消息广播，`WebSocketManager` 实现了客户端消息收发，`Room.Status` 状态机已支持 waiting→playing→finished 转换。关键扩展点是在服务端添加 `GameSession` 管理帧循环，在客户端添加 `GameWorld` 运行确定性模拟。

**Primary recommendation:** 服务端用 Go goroutine + ticker 实现纯转发式帧同步服务器，客户端用自定义定点数模块实现确定性模拟，不依赖 Cocos Creator 物理引擎（避免浮点不确定性）。

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** 实时动作对战游戏，塞尔达旷野之息战斗风格
- **D-02:** 2-4 人同场对战，俯视角或 2.5D 视角
- **D-03:** 帧同步（Lockstep）架构
- **D-04:** 服务端角色：接收所有客户端输入 → 按帧号打包 → 广播给所有客户端
- **D-05:** 客户端角色：收集本地输入 → 发送服务端 → 接收帧数据 → 确定性模拟执行
- **D-06:** 逻辑帧率 15 fps（每帧 66ms），渲染帧率独立（Cocos Creator 默认 60fps）
- **D-07:** 服务端不做游戏逻辑计算，只负责输入收集、帧号分配和广播转发
- **D-08:** 近战为主的战斗系统：挥砍/劈砍 + 闪避/翻滚 + 格挡/盾反
- **D-09:** 攻击判定基于碰撞检测（hitbox/hurtbox 模式）
- **D-10:** 闪避/翻滚期间有无敌帧（i-frame）
- **D-11:** 格挡可减少伤害，盾反（完美格挡时机）可反弹并造成硬直
- **D-12:** 输入类型：移动方向（虚拟摇杆）、攻击、闪避、格挡
- **D-13:** 每帧输入数据结构：{ frameId, playerId, moveX, moveY, actions: [attack|dodge|block] }
- **D-14:** 客户端输入预测 + 服务端帧确认的方式减少延迟感
- **D-15:** 胜负判定：最后存活者获胜
- **D-16:** 时间限制：3 分钟（180 秒 = 2700 逻辑帧 @ 15fps）
- **D-17:** 超时规则：时间到仍有多人存活时，血量最多者获胜；血量相同则平局
- **D-18:** 玩家 HP 归零时判定死亡，死亡后变为观战者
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

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| REQ-08 | 多人对战机制：实时多人同步、游戏状态管理、玩家行为同步、游戏结束判断 | 帧同步架构设计、GameSession 服务端管理、确定性模拟、胜负判定逻辑 |
| REQ-09 | 实时通信：WebSocket 连接管理、消息发送和接收、连接异常处理、重连机制 | 帧同步协议设计、输入收集/广播、掉线处理/重连恢复策略 |
</phase_requirements>

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| gorilla/websocket | 1.5.3 | WebSocket 服务端（已在 go.mod） | 项目已使用，成熟稳定，帧同步场景足够 |
| Cocos Creator | 3.8.x | 游戏引擎前端 | 项目已选定，schedule/update 机制支持自定义帧循环 |
| TypeScript | ES2015 target | 前端逻辑语言 | 项目已配置 strict mode |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| 自定义 FixedPoint 模块 | N/A（项目内建） | 定点数运算 | 所有游戏逻辑计算（位置、速度、伤害） |
| 自定义 DeterministicRNG | N/A（项目内建） | 确定性随机数 | 种子同步后的随机事件（如暴击判定） |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| 自定义 FixedPoint | @shaisrc/fixed-point (npm) | 外部依赖增加包体积，且依赖 BigInt（ES2020），微信小游戏兼容性不确定 |
| JSON 帧数据 | Protobuf/MsgPack | 性能更优但增加序列化复杂度，2-4 人对战 JSON 够用 |
| 自定义碰撞检测 | Cocos 2D Physics | 物理引擎使用浮点数，不保证确定性，帧同步场景必须避免 |
| gorilla/websocket | coder/websocket | gorilla 已 archived 但仍稳定，项目已在用无需迁移 |

**不使用外部定点数库的理由：** 项目 tsconfig 目标为 ES2015，不支持 BigInt。游戏逻辑所需的数学运算相对简单（加减乘除、AABB 碰撞），自定义一个轻量的整数缩放方案完全足够。

## Architecture Patterns

### Recommended Project Structure

```
backend/
├── internal/
│   ├── game/
│   │   ├── session.go        # GameSession：单局游戏管理
│   │   ├── frame.go          # 帧数据结构和帧缓冲
│   │   ├── input.go          # 输入数据结构和验证
│   │   └── manager.go        # GameManager：管理所有活跃 session
│   └── ws/
│       ├── hub.go            # (已有) 扩展支持游戏消息路由
│       ├── client.go         # (已有) 扩展消息类型分发
│       └── broadcaster.go    # (已有) 扩展帧数据广播
frontend/
├── assets/scripts/
│   ├── game/
│   │   ├── GameWorld.ts      # 确定性游戏世界模拟
│   │   ├── FrameSyncManager.ts # 帧同步管理（输入收集、帧接收、模拟推进）
│   │   ├── InputManager.ts   # 本地输入采集（虚拟摇杆 + 按钮）
│   │   ├── CombatSystem.ts   # 战斗系统（攻击、闪避、格挡逻辑）
│   │   ├── CollisionSystem.ts # AABB 碰撞检测（hitbox/hurtbox）
│   │   ├── PlayerEntity.ts   # 玩家实体（状态机、属性、帧数据）
│   │   └── GameConfig.ts     # 游戏数值配置（速度、伤害、帧数等）
│   ├── math/
│   │   ├── FixedPoint.ts     # 定点数运算模块
│   │   ├── FPVec2.ts         # 定点数二维向量
│   │   └── DeterministicRNG.ts # Mulberry32 确定性随机数
│   ├── ui/
│   │   ├── battle/
│   │   │   ├── BattleController.ts  # 战斗场景主控制器
│   │   │   ├── HUDController.ts     # 血条、计时器、玩家信息
│   │   │   └── ResultPanel.ts       # 结算面板
│   │   └── common/
│   │       └── VirtualJoystick.ts   # 虚拟摇杆组件
│   └── models/
│       └── ApiTypes.ts       # (已有) 扩展游戏消息类型
```

### Pattern 1: 服务端帧同步循环 (Server Frame Loop)

**What:** Go goroutine + time.Ticker 驱动的帧同步循环，每 66ms 收集一次输入并广播
**When to use:** 游戏开始后，每个 GameSession 独立运行

```go
// GameSession 核心循环
func (s *GameSession) Run() {
    ticker := time.NewTicker(66 * time.Millisecond) // 15fps
    defer ticker.Stop()

    for {
        select {
        case <-ticker.C:
            s.mu.Lock()
            frame := s.currentFrame
            inputs := s.collectInputs(frame)
            frameData := FrameData{
                FrameID: frame,
                Inputs:  inputs,
            }
            s.currentFrame++
            s.mu.Unlock()
            s.broadcastFrame(frameData)

            if s.currentFrame >= 2700 { // 3 min timeout
                s.broadcastTimeout()
                return
            }
        case <-s.done:
            return
        }
    }
}
```

### Pattern 2: 客户端确定性模拟 (Client Deterministic Simulation)

**What:** 接收服务端帧数据后，用定点数执行确定性模拟，渲染帧独立插值
**When to use:** 客户端收到每一帧广播数据时

```typescript
class GameWorld {
    private _logicFrame: number = 0;
    private _entities: PlayerEntity[] = [];
    private _rng: DeterministicRNG;

    tick(frameData: FrameData): void {
        for (const input of frameData.inputs) {
            const entity = this._entities.find(e => e.playerId === input.playerId);
            if (!entity) continue;
            entity.applyInput(input);
        }

        for (const entity of this._entities) {
            entity.updateMovement();
            entity.updateCombat();
        }

        this._resolveCollisions();
        this._checkDeathConditions();
        this._logicFrame++;
    }
}
```

### Pattern 3: Hitbox/Hurtbox 战斗系统

**What:** 帧数据驱动的碰撞区域，每个攻击动作有明确的活跃帧、hitbox 大小和伤害
**When to use:** 战斗系统中所有攻击判定

```typescript
interface AttackFrameData {
    startupFrames: number;   // 前摇帧数
    activeFrames: number;    // 攻击判定活跃帧数
    recoveryFrames: number;  // 后摇帧数
    hitbox: { offsetX: number; offsetY: number; width: number; height: number };
    damage: number;
    knockback: number;
}

const ATTACK_DATA: Record<string, AttackFrameData> = {
    slash: {
        startupFrames: 2,  // ~133ms 前摇 @ 15fps
        activeFrames: 3,   // ~200ms 判定窗口
        recoveryFrames: 4, // ~266ms 后摇
        hitbox: { offsetX: 30000, offsetY: 0, width: 40000, height: 20000 }, // 定点数单位
        damage: 20,
        knockback: 5000,
    },
};
```

### Pattern 4: 客户端输入预测

**What:** 本地输入立即应用显示（预测），收到服务端确认帧后校正
**When to use:** 减少输入延迟感

```typescript
class FrameSyncManager {
    private _pendingInputs: Map<number, PlayerInput> = new Map();
    private _confirmedFrame: number = 0;

    sendInput(input: PlayerInput): void {
        this._pendingInputs.set(input.frameId, input);
        this._predictLocally(input); // 立即在本地预测应用
        WebSocketManager.instance.send(JSON.stringify({
            type: 'frame_input',
            data: input,
        }));
    }

    onFrameReceived(frameData: FrameData): void {
        this._confirmedFrame = frameData.frameId;
        this._reconcile(frameData); // 用服务端确认数据校正预测
    }
}
```

### Anti-Patterns to Avoid

- **使用 Cocos 2D Physics 做游戏逻辑碰撞：** 物理引擎内部使用浮点运算，不同设备可能产生微小差异，在帧同步架构下会导致不同步。碰撞检测必须用自定义整数 AABB。
- **在 update() 中用 dt 驱动游戏逻辑：** Cocos 的 update(dt) 是变帧率的，不能用于帧同步逻辑。逻辑更新必须由服务端帧驱动。
- **直接修改 Node.position 做逻辑计算：** Cocos 的 Vec3 使用浮点数。逻辑位置必须用定点数维护，仅在渲染时转换为 Vec3 设置到节点。
- **帧同步消息走全局 Hub.broadcast：** 游戏帧数据只能发给同一局游戏的玩家，必须走 RoomBroadcaster 的房间级广播。

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| 定点数运算 | 浮点数 + "差不多" 精度 | 简单整数缩放模块（× 1000） | 浮点数跨平台不确定性是帧同步的头号杀手 |
| 确定性随机数 | Math.random() | Mulberry32 PRNG（种子同步） | Math.random() 不可控不可复现 |
| 帧数据协议 | 从零设计消息格式 | 复用现有 RoomEvent 结构扩展 type 字段 | 已有的 `{ type, timestamp, data }` 格式完全可扩展 |
| 虚拟摇杆 | 自己画圆弧+触摸计算 | 完整的 VirtualJoystick 组件（触摸区域+摇杆+死区） | 触摸边界、多指冲突、死区处理细节多 |
| 玩家状态机 | if/else 嵌套 | 有限状态机模式（FSM） | 攻击/闪避/格挡/硬直/死亡之间的转换规则复杂 |

## Common Pitfalls

### Pitfall 1: 浮点数不同步
**What goes wrong:** 不同设备上 `Math.sin(0.3)` 或 `0.1 + 0.2` 结果的最低位不同，几百帧后累积成可见差异
**Why it happens:** IEEE 754 浮点运算在不同 CPU/JS 引擎上舍入行为可能不同
**How to avoid:** 所有游戏逻辑运算使用整数定点数，渲染时再转浮点
**Warning signs:** 测试时两个客户端的玩家位置逐渐偏离

### Pitfall 2: 帧输入丢失或乱序
**What goes wrong:** WebSocket 消息偶尔延迟到达，导致某一帧缺少某玩家输入
**Why it happens:** 网络抖动、GC 暂停、客户端处理延迟
**How to avoid:** 服务端维护输入缓冲区，等待期过后为未收到的输入填充空操作（no-op）；客户端也维护帧缓冲区平滑播放
**Warning signs:** 玩家偶尔"卡顿"一下然后位置跳变

### Pitfall 3: 服务端 Ticker 精度
**What goes wrong:** `time.NewTicker(66ms)` 实际间隔受系统调度影响，可能波动为 60-80ms
**Why it happens:** Go runtime 调度和操作系统 timer 精度
**How to avoid:** 使用帧号作为逻辑时间源，不依赖实际时间间隔；服务端记录每帧的实际 timestamp 供客户端做插值
**Warning signs:** 游戏速度在服务器负载高时感觉忽快忽慢

### Pitfall 4: 碰撞检测遗漏（tunneling）
**What goes wrong:** 高速移动的 hitbox 在一帧内穿过 hurtbox 而未触发碰撞
**Why it happens:** 15fps 逻辑帧率下每帧移动距离较大
**How to avoid:** 使用 swept AABB 检测或限制最大移动速度不超过最小 hitbox 尺寸
**Warning signs:** 快速移动时攻击"穿过"了对手

### Pitfall 5: 客户端 send channel 满溢
**What goes wrong:** 网络慢时 WebSocket 发送缓冲满，消息被丢弃或连接断开
**Why it happens:** 现有 Client.send channel 为 256 buf，帧同步 15fps 广播频率较高
**How to avoid:** 帧数据优先级高于普通房间事件；监控 channel 积压，必要时主动断开慢客户端
**Warning signs:** 客户端突然断线，服务端日志显示 send channel full

### Pitfall 6: 游戏逻辑与渲染耦合
**What goes wrong:** 在 Cocos update() 回调里混合逻辑和渲染代码，导致帧率变化影响游戏速度
**Why it happens:** 习惯性地在 update(dt) 里写所有逻辑
**How to avoid:** 严格分离：GameWorld.tick() 只在收到帧数据时调用，update() 只负责插值渲染
**Warning signs:** 不同手机上游戏速度不同

## Code Examples

### 定点数模块 (FixedPoint.ts)

```typescript
// 使用 x1000 缩放，所有逻辑坐标和速度用此表示
// 1 逻辑单位 = 1000 FixedPoint 单位 ≈ 1 像素
const FP_SCALE = 1000;

function fpFromInt(v: number): number { return v * FP_SCALE; }
function fpToFloat(v: number): number { return v / FP_SCALE; }
function fpMul(a: number, b: number): number { return (a * b / FP_SCALE) | 0; }
function fpDiv(a: number, b: number): number { return (a * FP_SCALE / b) | 0; }

// 向量长度（避免 Math.sqrt，用近似或查表）
function fpDistance(dx: number, dy: number): number {
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const max = Math.max(absDx, absDy);
    const min = Math.min(absDx, absDy);
    // Octagonal approximation: max + 0.41 * min（误差 < 3%）
    return max + fpMul(min, 414) | 0; // 414 = 0.414 * 1000
}
```

### Mulberry32 确定性 RNG

```typescript
class DeterministicRNG {
    private _state: number;

    constructor(seed: number) {
        this._state = seed >>> 0;
    }

    next(): number {
        let t = this._state += 0x6D2B79F5;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    nextInt(min: number, max: number): number {
        return min + ((this.next() * (max - min + 1)) | 0);
    }
}
```

### AABB 碰撞检测

```typescript
interface AABB {
    x: number; y: number; // 定点数中心坐标
    hw: number; hh: number; // 定点数半宽半高
}

function aabbOverlap(a: AABB, b: AABB): boolean {
    return Math.abs(a.x - b.x) < (a.hw + b.hw)
        && Math.abs(a.y - b.y) < (a.hh + b.hh);
}
```

### 服务端帧数据结构 (Go)

```go
type PlayerInput struct {
    PlayerID string `json:"player_id"`
    MoveX    int    `json:"move_x"`    // -1000 ~ 1000 (定点数方向)
    MoveY    int    `json:"move_y"`    // -1000 ~ 1000
    Actions  []string `json:"actions"` // ["attack"], ["dodge"], ["block"], []
}

type FrameData struct {
    FrameID int           `json:"frame_id"`
    Inputs  []PlayerInput `json:"inputs"`
}
```

### WebSocket 消息类型扩展

```typescript
// 新增消息类型
type GameEventType =
    | 'game_start'       // 服务端 → 客户端：游戏开始，包含随机种子和初始位置
    | 'game_countdown'   // 服务端 → 客户端：倒计时 3-2-1
    | 'frame_input'      // 客户端 → 服务端：本帧输入
    | 'frame_data'       // 服务端 → 客户端：帧数据包（所有玩家输入）
    | 'player_dead'      // 客户端 → 服务端：玩家死亡通知（本地检测）
    | 'game_over'        // 服务端 → 客户端：游戏结束
    | 'game_result';     // 服务端 → 客户端：结算数据

interface GameStartData {
    seed: number;        // 确定性 RNG 种子
    players: Array<{
        id: string;
        spawnX: number;  // 定点数出生位置
        spawnY: number;
    }>;
    mapWidth: number;
    mapHeight: number;
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| 状态同步（发完整 state） | 帧同步（只发 input） | 一直是两种主流方案 | 帧同步带宽极低，适合 2-4 人对战 |
| 浮点数物理 | 定点数确定性模拟 | 帧同步游戏标准做法 | 确保多端完全一致 |
| gorilla/websocket (maintained) | gorilla/websocket (archived) | 2022 年后停止维护 | 仍然稳定可用，项目已在用 |

## Open Questions

1. **微信小游戏环境下 `Math.imul` 支持情况**
   - What we know: ES2015 规范包含 Math.imul，现代浏览器均支持
   - What's unclear: 微信小游戏 JavaScript 引擎（V8/JavaScriptCore）是否完全支持
   - Recommendation: 在实现阶段进行微信开发者工具实测，若不支持则用 polyfill

2. **WebSocket 帧数据包大小是否需要优化为二进制**
   - What we know: 2-4 人 JSON 帧数据约 200-500 bytes/帧，15fps 约 3-7.5 KB/s
   - What's unclear: 微信小游戏环境网络波动是否使 JSON 成为瓶颈
   - Recommendation: 先用 JSON，监测实际延迟后再决定是否切换二进制

3. **掉线重连如何恢复帧同步状态**
   - What we know: 服务端可以缓存最近 N 帧数据用于重连恢复
   - What's unclear: 重连后需要重新模拟多少帧才能追上当前状态
   - Recommendation: 实现简单的帧历史缓存（最近 150 帧 = 10 秒），重连后快速重放；超过缓存范围则判负退出

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Go | 后端帧同步服务 | ✓ | 1.23.2 | — |
| gorilla/websocket | WebSocket 通信 | ✓ | 1.5.3 | — |
| Node.js | 前端构建工具 | ✓ | 20.19.2 | — |
| Cocos Creator | 游戏引擎 | ✓ | 3.8.x (项目已配置) | — |
| TypeScript | 前端语言 | ✓ | ES2015 target | — |

**Missing dependencies with no fallback:** None

**Missing dependencies with fallback:** None — 本阶段不需要新增外部依赖

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Go testing (后端) + 手动测试 (前端 Cocos Creator) |
| Config file | backend/go.mod (已有 testing 支持) |
| Quick run command | `cd backend && go test ./internal/game/...` |
| Full suite command | `cd backend && go test ./...` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| REQ-08-1 | GameSession 帧循环正确运行 | unit | `go test ./internal/game/ -run TestFrameLoop` | ❌ Wave 0 |
| REQ-08-2 | 输入收集和帧广播 | unit | `go test ./internal/game/ -run TestInputBroadcast` | ❌ Wave 0 |
| REQ-08-3 | 定点数运算确定性 | unit (TS) | 手动测试 / Cocos Creator 预览 | ❌ Wave 0 |
| REQ-08-4 | AABB 碰撞检测正确性 | unit (TS) | 手动测试 / Cocos Creator 预览 | ❌ Wave 0 |
| REQ-09-1 | 帧同步消息路由 | integration | `go test ./internal/ws/ -run TestGameMessageRoute` | ❌ Wave 0 |
| REQ-09-2 | 掉线后帧缓存恢复 | unit | `go test ./internal/game/ -run TestReconnect` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `cd backend && go test ./internal/game/... -v`
- **Per wave merge:** `cd backend && go test ./... -v`
- **Phase gate:** Full backend test suite + 双客户端手动对战测试

### Wave 0 Gaps
- [ ] `backend/internal/game/session_test.go` — covers REQ-08-1, REQ-08-2
- [ ] `backend/internal/game/frame_test.go` — covers input/frame data serialization
- [ ] `backend/internal/ws/game_handler_test.go` — covers REQ-09-1
- [ ] 前端单元测试框架缺失（Cocos Creator 项目无内置测试方案）— 通过手动测试覆盖

## Recommended Values (Claude's Discretion)

以下为推荐的游戏数值配置（基于塞尔达旷野之息风格 + 15fps 帧率）：

### 角色属性
| 属性 | 值 | 定点数表示 | 说明 |
|------|-----|-----------|------|
| HP | 100 | 100 (整数) | 基础生命值 |
| 移动速度 | 3 像素/逻辑帧 | 3000 | 15fps × 3 = 45 像素/秒 |
| 闪避速度 | 8 像素/逻辑帧 | 8000 | 快速位移 |
| 闪避持续 | 4 帧 | — | ~266ms |
| 无敌帧 | 3 帧 | — | 闪避前 3 帧无敌 |

### 攻击数据
| 攻击 | 前摇 | 活跃 | 后摇 | 伤害 | Hitbox (w×h) |
|------|------|------|------|------|-------------|
| 挥砍 | 2帧 | 3帧 | 4帧 | 15 | 40×20 像素 |
| 劈砍 | 4帧 | 2帧 | 5帧 | 25 | 35×30 像素 |

### 格挡
| 属性 | 值 | 说明 |
|------|-----|------|
| 格挡减伤 | 70% | 减少 70% 伤害 |
| 盾反窗口 | 2 帧 | ~133ms，格挡启动的前 2 帧为完美格挡 |
| 盾反硬直 | 8 帧 | ~533ms，被盾反者进入硬直 |

### 地图
| 属性 | 值 | 说明 |
|------|-----|------|
| 地图宽度 | 800 像素 | 960×640 屏幕的战斗区域 |
| 地图高度 | 500 像素 | 留出 UI 空间 |
| 边界处理 | 硬边界 | 角色不能移出地图范围 |
| 出生点 | 四角 | 每个玩家在不同角落出生 |

### 掉线重连策略
| 策略 | 值 | 说明 |
|------|-----|------|
| 帧历史缓存 | 150 帧 (10秒) | 服务端缓存最近帧数据 |
| 重连超时 | 15 秒 | 超过 15 秒未重连判定为离线 |
| 重连恢复 | 快速重放缓存帧 | 跳过渲染，只执行逻辑 |
| 离线后处理 | AI 托管（简单站立不动） | 超时后角色站立不攻击 |

### RNG 种子分发
- 服务端在 `game_start` 消息中包含随机种子 `seed`
- 种子由 `crypto/rand` 生成
- 所有客户端用同一种子初始化 Mulberry32，保证随机序列一致

## Sources

### Primary (HIGH confidence)
- Cocos Creator 3.8 official docs — Schedule API, Physics Config, 2D Collider groups
- gorilla/websocket v1.5.3 — Hub pattern, connection lifecycle (项目已在用)
- Go 1.23 standard library — time.NewTicker, sync.RWMutex patterns

### Secondary (MEDIUM confidence)
- rezonegames/lockstep-tetris (GitHub) — Cocos Creator 3.8 + Go 帧同步参考实现
- Mulberry32 PRNG — 多篇文章交叉验证，2026年1月 emanueleferonato.com 详细分析
- SnapNet "Netcode Architectures" — Lockstep 架构详解，含 input buffer 策略
- @shaisrc/fixed-point (npm) — 定点数方案参考，但不直接使用（ES2020 BigInt 依赖）

### Tertiary (LOW confidence)
- 微信小游戏 Math.imul 支持情况 — 未找到明确官方文档，推测支持（ES2015 规范）

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — 基于项目已有技术栈，无新外部依赖
- Architecture: HIGH — 帧同步架构成熟，参考实现可查（lockstep-tetris），服务端纯转发模式最简单
- Pitfalls: HIGH — 定点数、帧缓冲、碰撞隧穿等均为帧同步领域已知问题
- Combat system: MEDIUM — hitbox/hurtbox 模式成熟，但具体数值平衡需要实际调试
- Reconnect: MEDIUM — 帧缓存快速重放方案可行，但边界情况（如重连时正好 game_over）需实现时处理

**Research date:** 2026-04-03
**Valid until:** 2026-05-03 (30 days — 技术栈稳定)
