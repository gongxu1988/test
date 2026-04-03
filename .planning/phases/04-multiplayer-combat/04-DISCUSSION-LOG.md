# Phase 4: 多人对战机制 - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-03
**Phase:** 04-multiplayer-combat
**Areas discussed:** 游戏类型, 同步架构, 战斗方式, 胜负条件, 帧同步帧率

---

## 游戏类型

| Option | Description | Selected |
|--------|-------------|----------|
| 回合制卡牌/棋类 | 类似斗地主、五子棋、UNO，玩家轮流操作 | |
| 实时动作/休闲 | 类似贪吃蛇大作战、球球大作战，玩家同时操作 | ✓ |
| 问答/竞速 | 类似答题王、成语接龙，限时抢答 | |

**User's choice:** 实时动作/休闲
**Notes:** 用户进一步描述为"类似塞尔达旷野之息战斗类"

---

## 同步架构

| Option | Description | Selected |
|--------|-------------|----------|
| 状态同步 | 服务端权威，客户端发送操作→服务端计算→广播状态 | |
| 帧同步（Lockstep） | 服务端只转发输入，所有客户端独立计算 | ✓ |

**User's choice:** 帧同步
**Notes:** 对确定性要求高，适合实时动作游戏

---

## 战斗方式

| Option | Description | Selected |
|--------|-------------|----------|
| 近战为主 | 挥砍/劈砍 + 闪避/翻滚 + 格挡/盾反，类似旷野之息核心循环 | ✓ |
| 近战+远程混合 | 近战基础上加弓箭/法术远程攻击 | |
| 简化版 | 只有攻击+闪避，不做格挡/盾反 | |

**User's choice:** 近战为主
**Notes:** 挥砍 + 闪避/翻滚 + 格挡/盾反，旷野之息核心战斗循环

---

## 具体游戏玩法

| Option | Description | Selected |
|--------|-------------|----------|
| 方向移动+碰撞类 | 贪吃蛇/球球大作战风格 | |
| 点击/触控动作类 | 消消乐对战/弹珠对战 | |
| 跑酷/竞速类 | 同屏竞速 | |
| 用户自定义 | 类似塞尔达旷野之息战斗类 | ✓ |

**User's choice:** 类似塞尔达旷野之息战斗类
**Notes:** 实时动作战斗，近战格斗

---

## 胜负条件

| Option | Description | Selected |
|--------|-------------|----------|
| 最后存活 | 最后存活的玩家获胜 | ✓ |
| 限时血量最多 | 时间到血量最多者获胜 | |
| 限时积分最高 | 时间到积分最高者获胜 | |

**User's choice:** 最后存活
**Notes:** 3 分钟时限，超时血量最多者获胜

---

## 单局游戏时长

| Option | Description | Selected |
|--------|-------------|----------|
| 2 分钟 | 短局 | |
| 3 分钟 | 推荐 | ✓ |
| 5 分钟 | 长局 | |

**User's choice:** 3 分钟

---

## 帧同步帧率

| Option | Description | Selected |
|--------|-------------|----------|
| 15 帧/秒 | 平衡流畅度和带宽，每帧 66ms | ✓ |
| 20 帧/秒 | 更流畅但对网络要求更高 | |
| 10 帧/秒 | 保守方案，节省带宽 | |

**User's choice:** 15 帧/秒
**Notes:** 微信小游戏网络环境下的平衡选择

---

## Claude's Discretion

- 角色移动速度、攻击伤害等数值平衡
- hitbox/hurtbox 大小和持续帧数
- 无敌帧帧数
- 掉线重连策略
- 战斗地图大小和边界
- 确定性随机数种子分发

## Deferred Ideas

None — discussion stayed within phase scope
