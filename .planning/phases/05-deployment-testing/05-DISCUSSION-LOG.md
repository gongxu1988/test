# Phase 5: 部署和测试 - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-03
**Phase:** 05-deployment-testing
**Areas discussed:** 微信云托管配置

---

## 服务实例规格

| Option | Description | Selected |
|--------|-------------|----------|
| 轻量级（0.25 核 / 0.5GB） | 开发测试阶段够用，成本最低，适合 MVP 验证 | ✓ |
| 标准（1 核 / 2GB） | 支持中等并发，适合小规模上线 | |
| 性能型（2 核 / 4GB） | 支持高并发实时对战，适合正式运营 | |

**User's choice:** 轻量级
**Notes:** MVP 验证阶段优先

---

## 自动扩缩容策略

| Option | Description | Selected |
|--------|-------------|----------|
| 固定实例数（1 个） | 最简单，MVP 阶段不需要自动扩缩，手动调整 | ✓ |
| 自动扩缩（1-3 个实例） | 基于 CPU/内存自动扩展，兼顾成本和弹性 | |
| 自动扩缩（1-10 个实例） | 大范围弹性，为未来高并发做准备 | |

**User's choice:** 固定 1 个实例
**Notes:** 手动调整

---

## WebSocket 长连接支持

| Option | Description | Selected |
|--------|-------------|----------|
| 开启 WebSocket + 心跳保活 | 云托管开启 WebSocket，客户端已有心跳机制 | ✓ |
| WebSocket + 自定义超时（300 秒） | 延长连接超时，减少断线重连 | |

**User's choice:** 开启 WebSocket + 心跳保活
**Notes:** 客户端心跳已在 Phase 1 实现

---

## 前端小游戏部署方式

| Option | Description | Selected |
|--------|-------------|----------|
| 微信开发者工具直接上传 | 标准手动流程：Cocos 构建 → 开发者工具上传 → 审核 | ✓ |
| CI/CD 自动构建上传 | miniprogram-ci 自动化，适合频繁迭代 | |

**User's choice:** 微信开发者工具直接上传
**Notes:** MVP 阶段手动流程

---

## 数据库配置

| Option | Description | Selected |
|--------|-------------|----------|
| 使用微信云托管内置 MySQL | 内网实例 + 环境变量注入，清理硬编码默认值 | ✓ |
| 继续使用现有外部 MySQL | 保持当前配置，环境变量覆盖 | |

**User's choice:** 使用微信云托管内置 MySQL
**Notes:** 清理 config.go 硬编码敏感值

---

## 域名与 HTTPS 配置

| Option | Description | Selected |
|--------|-------------|----------|
| 使用云托管默认域名 | 自动 HTTPS，无需额外操作 | ✓ |
| 绑定自定义域名 | 需要备案 + SSL 证书 | |

**User's choice:** 使用云托管默认域名
**Notes:** 自动 HTTPS

---

## Claude's Discretion

- Dockerfile 构建策略和基础镜像
- 容器健康检查配置
- 环境变量命名规范
- container.config.json 参数
- 系统测试用例和覆盖范围
- 构建脚本实现细节

## Deferred Ideas

- CI/CD 自动化 — 正式运营阶段
- 自定义域名 — 需要备案
- 自动扩缩容 — 用户量增长后
- 压力测试 — 正式上线前
