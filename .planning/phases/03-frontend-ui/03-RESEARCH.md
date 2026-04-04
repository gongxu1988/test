# Phase 3: 前端基础界面 - Research

**Researched:** 2026-04-03
**Domain:** Cocos Creator 3.x + WeChat Mini Game + TypeScript
**Confidence:** HIGH

## Summary

当前仓库已经存在 `frontend/assets/scripts/` 下的前端代码和微信开发者工具项目配置。微信小游戏工程仍需要标准入口文件 `game.json` / `game.js`，本阶段应在现有 `frontend` 工程基础上补齐小游戏入口并继续完善登录页（LoginScene）、大厅页（LobbyScene）和房间详情页（RoomDetailScene）相关能力。

前端通过 REST API（`wx.request` 或 `XMLHttpRequest`）与已完成的 Go 后端通信，WebSocket 连接用于房间内实时事件。微信小游戏平台有严格限制：主包 4MB、总包 30MB、不支持 `fetch` API、iOS 内存上限 1-1.4GB。

**Primary recommendation:** 以当前 `frontend` 微信小游戏工程为基础继续开发，保留标准入口文件 `game.json` / `game.js`，采用 `XMLHttpRequest` 封装 HTTP 请求层（跨平台兼容），WebSocket 使用标准 `WebSocket` 接口（微信环境自动适配），UI 基于内置组件（ScrollView + Layout + Prefab）实现，屏幕适配采用 720×1280 设计分辨率 + SafeArea 组件。

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** 使用 Cocos Creator 3.x，TypeScript 作为开发语言
- **D-02:** 面向微信小游戏平台构建，遵循微信小游戏规范
- **D-03:** 卡通风格，清新明亮
- **D-04:** 蓝绿色调为主（天蓝 + 青绿主色，白色背景）
- **D-05:** 整体视觉轻松休闲，符合多人对战小游戏定位
- **D-06:** 品牌欢迎页设计：游戏 Logo + 卡通插画背景 + 底部"微信登录"按钮
- **D-07:** 调用微信登录 API，获取 code 后通过 `POST /api/auth/login` 换取 JWT Token
- **D-08:** 标准场景切换转场，登录 → 主页 → 房间详情
- **D-09:** 使用 Cocos Creator 场景管理器进行页面管理
- **D-10:** 列表布局展示房间
- **D-11:** 每个房间卡片显示丰富信息：房间名称、房主头像 + 昵称、当前人数/最大人数、房间状态、创建时间、游戏模式标签
- **D-12:** 调用 `GET /api/rooms` 获取房间数据，支持分页加载
- **D-13:** 房间列表按创建时间倒序排列（继承 Phase 2 决策）
- **D-14:** 显示房间完整信息和已加入玩家列表
- **D-15:** 提供"加入房间"操作按钮（`POST /api/rooms/{id}/join`）

### Claude's Discretion
- 加载状态和骨架屏的具体实现方式
- 按钮交互动效和反馈
- 错误提示的具体文案和样式
- 空房间列表的空状态插画设计
- 屏幕适配的具体实现细节

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| REQ-06 | 用户登录和认证（微信登录集成） | wx.login → code → POST /api/auth/login → JWT Token 完整流程已研究 |
| REQ-07 | 房间列表显示和房间管理界面 | ScrollView + Layout + Prefab 列表方案，分页加载，WebSocket 实时更新 |
</phase_requirements>

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Cocos Creator | 3.8.8 | 游戏引擎 + 编辑器 | 最新稳定版，微信小游戏官方支持，性能优化（getSystemInfoSync 缓存） |
| TypeScript | (Cocos 内置) | 开发语言 | Cocos Creator 3.x 默认 TypeScript，类型安全 |
| WeChat DevTools | Latest | 微信小游戏调试 | 微信官方开发工具，真机预览必需 |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Noto Sans SC (TTF) | Latest | 中文字体 | 所有 UI 文本渲染，Regular + Bold 两个字重 |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| XMLHttpRequest | wx.request() | XMLHttpRequest 跨平台兼容（浏览器 + 微信），wx.request 仅微信平台；推荐 XMLHttpRequest |
| 标准 WebSocket | wx.connectSocket() | Cocos 标准 WebSocket 在微信环境自动适配，无需直接调用 wx API |
| 自定义列表 | 第三方虚拟列表 | 本阶段房间数量有限（分页 20 条），标准 ScrollView + Prefab 足够 |

**Installation:**
Cocos Creator 3.8.8 通过官网下载安装（IDE + 引擎一体），无需 npm install。
微信开发者工具单独下载安装。

**Version verification:**
- Cocos Creator 3.8.8 — 2025-12-18 发布（来源：Cocos 官方公告）
- WeChat DevTools — 持续更新，使用最新版

## Architecture Patterns

### Recommended Project Structure

```
assets/
├── scenes/              # 场景文件 (.scene)
│   ├── LoginScene.scene
│   ├── LobbyScene.scene
│   └── RoomDetailScene.scene
├── scripts/             # TypeScript 脚本
│   ├── managers/        # 全局管理器（单例）
│   │   ├── AuthManager.ts      # 登录认证管理
│   │   ├── HttpManager.ts      # HTTP 请求封装
│   │   ├── WebSocketManager.ts # WebSocket 连接管理
│   │   └── SceneManager.ts     # 场景切换 + 转场动画
│   ├── ui/              # UI 组件脚本
│   │   ├── login/       # 登录场景相关
│   │   │   └── LoginController.ts
│   │   ├── lobby/       # 大厅场景相关
│   │   │   ├── LobbyController.ts
│   │   │   └── RoomCardItem.ts
│   │   └── room/        # 房间详情相关
│   │   │   └── RoomDetailController.ts
│   │   └── common/      # 通用 UI 组件
│   │       ├── ToastManager.ts
│   │       └── LoadingOverlay.ts
│   ├── models/          # 数据模型 / 接口定义
│   │   └── ApiTypes.ts
│   └── utils/           # 工具函数
│       └── TimeUtil.ts
├── prefabs/             # 预制体
│   ├── RoomCard.prefab
│   ├── PlayerSlot.prefab
│   ├── SkeletonCard.prefab
│   └── Toast.prefab
├── textures/            # 图片资源
│   ├── icons/           # 图标
│   ├── bg/              # 背景图
│   └── common/          # 通用图片（9-slice 等）
├── fonts/               # 字体文件
│   ├── NotoSansSC-Regular.ttf
│   └── NotoSansSC-Bold.ttf
└── audio/               # 音效（本阶段可选）
```

### Pattern 1: Manager 单例模式（全局管理器）

**What:** 使用持久化根节点（`director.addPersistRootNode`）承载全局管理器，跨场景生存。
**When to use:** HTTP 请求、WebSocket 连接、认证状态等需要跨场景持久化的服务。
**Example:**
```typescript
// Source: Cocos Creator docs — Persistent Nodes
import { _decorator, Component, director, Node } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('GameManager')
export class GameManager extends Component {
    private static _instance: GameManager | null = null;

    static get instance(): GameManager {
        return this._instance!;
    }

    onLoad() {
        if (GameManager._instance) {
            this.node.destroy();
            return;
        }
        GameManager._instance = this;
        director.addPersistRootNode(this.node);
    }
}
```

### Pattern 2: HTTP 请求封装（XMLHttpRequest）

**What:** 基于 XMLHttpRequest 封装 Promise-based HTTP 客户端，自动附加 JWT Token。
**When to use:** 所有 REST API 调用（登录、房间列表、加入房间等）。
**Example:**
```typescript
// 跨平台 HTTP 请求，微信小游戏和浏览器均支持 XMLHttpRequest
export class HttpManager {
    private baseUrl: string = '';
    private token: string = '';

    setToken(token: string) { this.token = token; }

    request<T>(method: string, path: string, body?: any): Promise<T> {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open(method, this.baseUrl + path);
            xhr.setRequestHeader('Content-Type', 'application/json');
            if (this.token) {
                xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
            }
            xhr.timeout = 5000;
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    resolve(JSON.parse(xhr.responseText));
                } else {
                    reject(JSON.parse(xhr.responseText));
                }
            };
            xhr.onerror = () => reject(new Error('网络错误'));
            xhr.ontimeout = () => reject(new Error('网络连接超时'));
            xhr.send(body ? JSON.stringify(body) : null);
        });
    }
}
```

### Pattern 3: 微信登录流程

**What:** wx.login → code → 后端换取 JWT Token → 存储 Token → 跳转大厅。
**When to use:** 登录场景。
**Example:**
```typescript
// Source: WeChat Mini Game docs — wx.login
async loginWithWeChat(): Promise<void> {
    const wx = (window as any).wx;
    if (!wx) throw new Error('非微信环境');

    const code = await new Promise<string>((resolve, reject) => {
        wx.login({
            success: (res: any) => resolve(res.code),
            fail: (err: any) => reject(new Error(err.errMsg)),
        });
    });

    const result = await HttpManager.instance.request<{ token: string }>(
        'POST', '/api/auth/login', { code }
    );
    HttpManager.instance.setToken(result.token);
}
```

### Pattern 4: WebSocket 连接管理

**What:** 使用标准 WebSocket API（Cocos 在微信环境自动适配），管理连接生命周期和重连。
**When to use:** 加入房间后的实时事件监听。
**Example:**
```typescript
// Source: Cocos Creator docs — WebSocket Client
export class WebSocketManager {
    private ws: WebSocket | null = null;
    private reconnectAttempts = 0;
    private maxReconnect = 3;

    connect(url: string, token: string) {
        this.ws = new WebSocket(`${url}?token=${token}`);

        this.ws.onopen = () => { this.reconnectAttempts = 0; };
        this.ws.onmessage = (event) => {
            const data = JSON.parse(event.data);
            // data.type: 'player_joined' | 'player_left' | 'room_status_changed' | 'room_closed'
            this.dispatchEvent(data);
        };
        this.ws.onclose = () => { this.tryReconnect(url, token); };
        this.ws.onerror = () => {};
    }
}
```

**关键点：** 后端 WebSocket 端点支持 query parameter `token`（见 `ws/handler.go` 第 23-24 行），因此微信小游戏可以通过 URL 参数传递 JWT Token，避免 Header 限制问题。

### Pattern 5: 场景转场动画

**What:** 使用 `cc.tween` 实现场景内容的淡入/滑入动画，配合 `director.loadScene` 切换。
**When to use:** 所有场景切换。
**Example:**
```typescript
// Source: Cocos Creator docs — Tween + Scene Management
import { director, tween, UIOpacity, Vec3 } from 'cc';

// 淡出当前场景 → 加载新场景
fadeToScene(sceneName: string, duration: number = 0.3) {
    const opacity = this.node.getComponent(UIOpacity)!;
    tween(opacity)
        .to(duration, { opacity: 0 }, { easing: 'quadOut' })
        .call(() => director.loadScene(sceneName))
        .start();
}

// 新场景 onLoad 中播放入场动画
slideInFromRight(node: Node, duration: number = 0.25) {
    const pos = node.position;
    node.setPosition(720, pos.y, pos.z);
    tween(node)
        .to(duration, { position: new Vec3(pos.x, pos.y, pos.z) }, { easing: 'quadOut' })
        .start();
}
```

### Anti-Patterns to Avoid

- **直接使用 `fetch` API：** 微信小游戏不支持 `fetch`，构建后在真机上会报错。必须使用 `XMLHttpRequest` 或 `wx.request`。
- **在 ScrollView content 上同时使用 Widget + Layout：** 两者冲突，只能二选一。推荐用 Layout 管理子节点排列。
- **一次性实例化大量 Prefab：** 会导致卡帧。对列表使用分帧加载（Generator + scheduler）或虚拟列表。
- **忽略 class name 唯一性：** Cocos Creator 要求所有组件脚本类名全局唯一，不同文件夹的同名类会冲突。
- **在 WebSocket 发送 TypedArray 而非 ArrayBuffer：** 微信小游戏真机上 `ws.send(uint8Array)` 会失败，必须发送 `.buffer` 属性。

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| 安全区域适配 | 手动计算刘海/底部距离 | Cocos `SafeArea` 组件 | 自动调用 `sys.getSafeAreaRect()`，适配所有设备 |
| 列表布局 | 手动计算子节点位置 | `cc.Layout` 组件 + `cc.ScrollView` | 自动排列、间距、溢出处理 |
| 节点缓动动画 | setTimeout + 手动插值 | `cc.tween` API | 支持缓动函数、链式调用、repeat、parallel |
| 圆形头像裁剪 | Canvas 2D 手动裁剪 | `cc.Mask` 组件 (ELLIPSE 模式) | 原生支持椭圆/矩形遮罩 |
| 九宫格缩放 | 手动切割图片 | Sprite 的 `sliced` 模式 + SpriteFrame border 设置 | Cocos 内置 9-slice 渲染 |
| 场景持久化数据 | 静态全局变量 | `director.addPersistRootNode` | 官方支持跨场景存活节点 |

**Key insight:** Cocos Creator 3.x 内置 UI 系统已覆盖本阶段所有 UI 需求（ScrollView、Layout、Mask、SafeArea、Tween），无需引入任何第三方 UI 库。

## Common Pitfalls

### Pitfall 1: 微信小游戏不支持 fetch API
**What goes wrong:** 开发时在浏览器正常运行的 `fetch` 调用，发布到微信小游戏真机后直接报错 `fetch is not defined`。
**Why it happens:** 微信小游戏运行环境不是标准浏览器，缺少 `fetch` polyfill。
**How to avoid:** 统一使用 `XMLHttpRequest` 封装 HTTP 请求层。`XMLHttpRequest` 在浏览器和微信小游戏环境均可用。
**Warning signs:** 仅在浏览器预览测试、未在微信开发者工具真机预览中测试。

### Pitfall 2: 主包超过 4MB 限制
**What goes wrong:** 构建后 wechatgame 包超过 4MB，无法上传。
**Why it happens:** TTF 中文字体文件体积大（思源黑体完整版 >10MB），大量未压缩图片资源。
**How to avoid:**
- TTF 字体做子集化（仅包含项目用到的字符），或使用微信系统字体作为 fallback
- 图片使用 ASTC 压缩（Cocos 构建选项），比 PNG 体积减少 50%+
- 可通过 `game.json` 中的分包配置拆分场景资源；当前仓库至少需要保留该入口文件以承载后续小游戏配置
- 开启 Cocos Creator 的"Start Scene Asset Bundle"选项加速首屏
**Warning signs:** 构建产物 > 3MB 时需要关注。

### Pitfall 3: iOS 内存超限崩溃
**What goes wrong:** iPhone 6s/7/8（2GB RAM）上游戏突然被系统杀掉。
**Why it happens:** iOS 微信小游戏内存上限 1GB（2GB 设备），微信框架自身占用 ~70MB。
**How to avoid:**
- cc.Label 使用 `cacheMode = CHAR` 位图缓存
- 场景切换时释放未使用资源（`assetManager.releaseAll()`）
- 图片使用 ASTC 压缩
- 音频使用单声道
**Warning signs:** 使用 Xcode Instruments 或 Perfdog 监控内存。

### Pitfall 4: WebSocket Token 传递限制
**What goes wrong:** 微信小游戏 WebSocket 不支持自定义 Header（某些版本限制）。
**Why it happens:** `wx.connectSocket` 的 header 参数可能不完全支持自定义字段。
**How to avoid:** 后端已支持 URL query parameter 方式传递 token（`/ws?token=xxx`），使用此方式。
**Warning signs:** WebSocket 连接 401 错误。

### Pitfall 5: ScrollView content 上同时添加 Widget 和 Layout
**What goes wrong:** 布局错乱，子节点位置不正确。
**Why it happens:** Widget 和 Layout 对同一节点的尺寸/位置计算互相冲突。
**How to avoid:** content 节点只用 Layout 组件管理子节点排列，ScrollView 的 view 节点用 Widget 控制可见区域大小。
**Warning signs:** 子节点重叠或间距异常。

### Pitfall 6: 组件类名全局冲突
**What goes wrong:** 两个不同路径下的 TypeScript 组件使用相同类名，构建报错或行为异常。
**Why it happens:** Cocos Creator 3.x 要求 `@ccclass` 装饰器的类名全局唯一。
**How to avoid:** 类名加场景前缀（如 `LobbyRoomCard`），或使用完整路径作为 ccclass 参数。
**Warning signs:** 控制台警告 "Class name duplicated"。

## Code Examples

### 完整的微信登录 → JWT Token 流程

```typescript
// Source: WeChat docs + backend routes.go API contract
import { _decorator, Component, director, Label } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('LoginController')
export class LoginController extends Component {
    @property(Label)
    btnLabel: Label = null!;

    private isLoading = false;

    async onLoginBtnClick() {
        if (this.isLoading) return;
        this.isLoading = true;
        this.btnLabel.string = '登录中...';

        try {
            const wx = (window as any).wx;
            if (!wx) throw new Error('非微信环境');

            // Step 1: 获取微信 login code
            const code = await new Promise<string>((resolve, reject) => {
                wx.login({
                    timeout: 5000,
                    success: (res: any) => resolve(res.code),
                    fail: (err: any) => reject(new Error(err.errMsg)),
                });
            });

            // Step 2: 发送 code 到后端换取 JWT Token
            // 后端 API: POST /api/auth/login { "code": "wx_auth_code" } → { "token": "jwt..." }
            const result = await HttpManager.instance.request<{ token: string }>(
                'POST', '/api/auth/login', { code }
            );

            // Step 3: 保存 Token，后续请求自动携带
            HttpManager.instance.setToken(result.token);

            // Step 4: 切换到大厅场景
            director.loadScene('LobbyScene');
        } catch (err: any) {
            this.btnLabel.string = '微信登录';
            ToastManager.show(err.message || '登录失败');
        } finally {
            this.isLoading = false;
        }
    }
}
```

### 房间列表分页加载

```typescript
// Source: Cocos Creator docs — ScrollView + backend room.go API contract
// 后端 API: GET /api/rooms?status=&page=1&page_size=20 → RoomResponse[]
@ccclass('LobbyController')
export class LobbyController extends Component {
    @property(ScrollView) scrollView: ScrollView = null!;
    @property(Node) contentNode: Node = null!;
    @property(Prefab) roomCardPrefab: Prefab = null!;

    private page = 1;
    private pageSize = 20;
    private isLoading = false;
    private hasMore = true;

    onLoad() {
        this.loadRooms();
        this.scrollView.node.on('scroll-to-bottom', this.onScrollToBottom, this);
    }

    async loadRooms() {
        if (this.isLoading || !this.hasMore) return;
        this.isLoading = true;

        const rooms = await HttpManager.instance.request<RoomResponse[]>(
            'GET', `/api/rooms?page=${this.page}&page_size=${this.pageSize}`
        );

        for (const room of rooms) {
            const node = instantiate(this.roomCardPrefab);
            node.getComponent(RoomCardItem)!.setData(room);
            this.contentNode.addChild(node);
        }

        this.hasMore = rooms.length === this.pageSize;
        this.page++;
        this.isLoading = false;
    }

    onScrollToBottom() { this.loadRooms(); }
}
```

### WebSocket 事件消息格式

```typescript
// Source: backend/internal/ws/broadcaster.go — RoomEvent struct
interface RoomEvent {
    type: 'player_joined' | 'player_left' | 'room_status_changed' | 'room_closed';
    timestamp: string;  // ISO 8601
    data: {
        player_id?: number;
        current_players?: number;
        status?: string;
    };
}
```

### SafeArea 适配

```typescript
// Source: Cocos Creator docs — SafeArea component
// 在场景根节点添加 SafeArea 组件即可自动适配刘海屏
// SafeArea 会自动添加 Widget 组件并根据 sys.getSafeAreaRect() 调整边距
// 无需代码，直接在编辑器中给顶层 UI 节点添加 SafeArea 组件
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Cocos Creator 2.x `cc.Node` API | 3.x ECS 架构，`@ccclass` 装饰器 | 3.0 (2021) | API 完全重构，2.x 代码无法直接迁移 |
| Canvas 组件 fitWidth/fitHeight | 项目设置页面配置 | 3.x | 不再在 Canvas 组件上设置适配模式 |
| `cc.loader` 资源加载 | `assetManager` + Bundle 系统 | 3.0 | 更精细的资源管理和分包支持 |
| `cc.Action` 动作系统 | `cc.tween` 缓动系统 | 3.0 | 更简洁的链式 API |
| 手动 WebSocket 适配 | Cocos 标准 WebSocket（自动适配微信） | 3.x | 无需条件编译 |

**Deprecated/outdated:**
- `cc.loader` → 使用 `assetManager`
- `cc.Action` → 使用 `tween()`
- Canvas 组件的 `fitWidth`/`fitHeight` 属性 → 项目设置
- `cc.Node.on('touchstart')` 旧写法 → `node.on(Node.EventType.TOUCH_START)` 或 `input.on(Input.EventType.TOUCH_START)`

## Open Questions

1. **TTF 字体子集化策略**
   - What we know: 完整 NotoSansSC TTF > 10MB，会超出主包 4MB 限制
   - What's unclear: 具体需要包含哪些字符范围（项目用到的中文字符集）
   - Recommendation: 构建时使用 fontmin 工具子集化，或先用系统字体开发，后期再换 TTF

2. **后端 API BaseURL 配置**
   - What we know: 微信小游戏要求 HTTPS + 已备案域名
   - What's unclear: 开发环境和生产环境的 API 地址管理策略
   - Recommendation: 通过现有前端配置模块、构建参数以及 `game.json` 共同区分环境，避免把环境切换逻辑散落到运行时代码中

3. **房间卡片是否需要虚拟列表**
   - What we know: 分页 20 条，正常使用不会有海量数据
   - What's unclear: 长时间使用后累积数据量是否会影响性能
   - Recommendation: Phase 3 使用标准 ScrollView + Prefab 即可，性能问题出现时再优化

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Cocos Creator CLI / 构建工具 | ✓ | v20.19.2 | — |
| npm | 依赖管理 | ✓ | 10.8.2 | — |
| Cocos Creator | 引擎 + 编辑器 | 需安装 | 3.8.8 推荐 | — |
| WeChat DevTools | 小游戏调试和预览 | 需安装 | Latest | — |

**Missing dependencies with no fallback:**
- Cocos Creator 3.8.x — 必须安装，可从 https://www.cocos.com/creator-download 下载
- WeChat DevTools — 必须安装，可从 https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html 下载

**Missing dependencies with fallback:**
- None

## Backend API Contract Summary

以下 API 已由 Phase 1/2 实现，前端直接对接：

### REST API

| Endpoint | Method | Request | Response | Notes |
|----------|--------|---------|----------|-------|
| `/api/auth/login` | POST | `{ "code": "wx_code" }` | `{ "token": "jwt" }` | JWT 24h 有效期 |
| `/api/rooms` | GET | query: `status`, `page`, `page_size` | `RoomResponse[]` | page_size 默认 20，最大 100 |
| `/api/rooms/{id}` | GET | — | `RoomResponse` | 404 时返回 `{ "error": "room not found" }` |
| `/api/rooms/{id}/join` | POST | — | `RoomResponse` | 409 冲突时返回错误 |
| `/api/rooms/{id}/leave` | POST | — | `{ "status": "ok" }` | — |

### RoomResponse 结构

```typescript
interface RoomResponse {
    id: number;
    name: string;
    owner_id: number;
    max_players: number;
    current_players: number;
    status: 'waiting' | 'playing' | 'finished';
    created_at: string;  // ISO 8601: "2006-01-02T15:04:05Z"
    updated_at: string;
}
```

### WebSocket

| Property | Value |
|----------|-------|
| Endpoint | `/ws?token=jwt_token` |
| Auth | URL query param `token` 或 `Authorization` header |
| Message Format | `{ "type": "event_type", "timestamp": "ISO8601", "data": {...} }` |

**Event Types:**
- `player_joined` — `{ player_id, current_players }`
- `player_left` — `{ player_id, current_players }`
- `room_status_changed` — `{ status }`
- `room_closed` — `{}`

## Screen Adaptation Strategy

| Property | Value |
|----------|-------|
| 设计分辨率 | 720 × 1280 px |
| 适配模式 | SHOW_ALL（fitHeight 优先） |
| 安全区域 | 顶部 88px + 底部 68px |
| SafeArea 组件 | 添加到每个场景的 UI 根节点 |
| Widget 组件 | 用于锚定 header/footer 等固定位置元素 |
| 最小触控区域 | 88 × 88 px |

**Configuration:**
```typescript
// 在 Cocos Creator 项目设置中配置，非代码设置
// 项目设置 → 项目数据 → 设计分辨率：720 × 1280
// 项目设置 → 项目数据 → 适配屏幕宽度 / 适配屏幕高度
```

## WeChat Mini Game Platform Constraints

| Constraint | Limit | Impact on Phase 3 |
|------------|-------|-------------------|
| 主包大小 | 4MB | 字体和大图必须优化或分包 |
| 总包大小 | 30MB | 充裕，不是瓶颈 |
| 并发 WebSocket | 5 个 | 足够（仅需 1 个连接） |
| 不支持 fetch | — | 使用 XMLHttpRequest |
| 不支持 WebView | — | 不影响 |
| iOS 内存限制 | 1-1.4GB | 需关注资源释放 |
| HTTPS 要求 | 必须 | API 服务器需配置 SSL |
| 域名白名单 | 仅公网直连模式必需 | 使用 `wx.cloud.callContainer` / `connectContainer` 时可免配置，使用 `wx.request` / `wx.connectSocket` 公网直连时仍需配置 |

## Sources

### Primary (HIGH confidence)
- Cocos Creator 3.8 Official Docs — Project structure, ScrollView, SafeArea, Scene management, Tween API
  - https://docs.cocos.com/creator/3.8/manual/en/
- WeChat Mini Game Official Docs — wx.login, wx.request, wx.connectSocket, package limits
  - https://developers.weixin.qq.com/minigame/dev/
- Backend source code — API contracts from `routes.go`, `room.go`, `handler.go`, `broadcaster.go`

### Secondary (MEDIUM confidence)
- Cocos Creator V3.8.8 release notes — https://www.nxrte.com/zixun/63785.html
- Cocos Creator GitHub TS coding style — https://github.com/cocos/cocos-engine/blob/v3.8.8/docs/TS_CODING_STYLE.md
- WeChat community posts on wx.request / fetch compatibility

### Tertiary (LOW confidence)
- Blog posts on ScrollView optimization and frame-by-frame loading patterns

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — Cocos Creator 3.8.8 版本已确认，微信小游戏官方支持
- Architecture: HIGH — 基于 Cocos 官方文档推荐的模式（PersistRootNode、ScrollView、SafeArea）
- Pitfalls: HIGH — 微信小游戏 fetch 不支持已被多个来源确认，内存限制来自官方文档
- API Contract: HIGH — 直接来自项目后端源代码

**Research date:** 2026-04-03
**Valid until:** 2026-05-03 (30 days — Cocos Creator 稳定版变化缓慢)
