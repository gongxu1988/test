---
phase: 3
slug: frontend-ui
status: draft
engine: cocos-creator-3.x
platform: wechat-mini-game
created: 2026-04-03
---

# Phase 3 — UI 设计合约（前端基础界面）

> Cocos Creator 3.x 微信小游戏前端的视觉与交互合约。由 gsd-ui-researcher 生成，gsd-ui-checker 验证。

---

## 1. 设计系统

| 属性 | 值 |
|------|-----|
| 引擎 | Cocos Creator 3.x |
| 开发语言 | TypeScript |
| 目标平台 | 微信小游戏 |
| UI 组件 | Cocos Creator 内置（cc.Node, cc.Sprite, cc.Label, cc.Layout, cc.ScrollView, cc.Button, cc.EditBox） |
| 图标风格 | 卡通填充风格，圆角，2px 描边，与整体视觉一致 |
| 字体 | 思源黑体（Noto Sans SC）Regular + Bold，TTF 格式加载 |
| 资源管理 | Cocos Creator Bundle 系统，按场景分包 |

---

## 2. 设计分辨率

| 属性 | 值 |
|------|-----|
| 设计分辨率 | 720 × 1280 px |
| 适配策略 | SHOW_ALL + 安全区域适配 |
| 适配模式 | Canvas 的 fitHeight 为主，fitWidth 为辅 |
| 安全区域 | 顶部预留 88px（状态栏 + 刘海），底部预留 68px（Home Indicator） |
| 最小触控区域 | 88 × 88 px（符合微信小游戏触控规范） |

**适配规则：**
- 使用 `cc.view.setDesignResolutionSize(720, 1280, cc.ResolutionPolicy.SHOW_ALL)`
- 所有 UI 锚点基于安全区域内布局
- 长列表使用 cc.ScrollView，滚动方向为垂直
- 弹窗/Toast 居中于安全区域

---

## 3. 间距比例

所有间距值为 4 的倍数，单位为设计分辨率像素。

| Token | 值 | 用途 |
|-------|------|------|
| xs | 8px | 图标与文字间距、行内紧凑间距 |
| sm | 12px | 标签内边距、紧凑元素间距 |
| md | 16px | 卡片内边距、默认元素间距 |
| lg | 24px | 区块间距、列表项间距 |
| xl | 32px | 场景区域间距 |
| 2xl | 48px | 主要区块分隔 |
| 3xl | 64px | 页面级留白 |

**例外：**
- 微信登录按钮距底部安全区域：80px
- 房间卡片之间间距：16px
- ScrollView 内容上下 padding：24px

---

## 4. 字体排版

字体文件：`NotoSansSC-Regular.ttf` + `NotoSansSC-Bold.ttf`，通过 Cocos Creator 资源管理加载。

| 角色 | 尺寸 | 字重 | 行高 | cc.Label 设置 |
|------|------|------|------|---------------|
| 标题 Display | 48px | Bold (700) | 1.2 | fontSize=48, lineHeight=58 |
| 大标题 Heading | 36px | Bold (700) | 1.25 | fontSize=36, lineHeight=45 |
| 副标题 Subheading | 28px | Bold (700) | 1.3 | fontSize=28, lineHeight=36 |
| 正文 Body | 24px | Regular (400) | 1.5 | fontSize=24, lineHeight=36 |
| 标签 Label | 20px | Regular (400) | 1.4 | fontSize=20, lineHeight=28 |
| 辅助 Caption | 16px | Regular (400) | 1.4 | fontSize=16, lineHeight=22 |

**规则：**
- 所有 cc.Label 组件设置 `cacheMode = CHAR`（位图缓存，提升渲染性能）
- 中文文本不使用斜体
- 溢出处理：标题类使用 CLAMP + 省略号，正文类使用 SHRINK 自适应

---

## 5. 色彩合约

### 主色板

| 角色 | 色值 | RGB | 用途 |
|------|------|-----|------|
| **主色 Primary** | `#4ECDC4` | (78, 205, 196) | 主按钮、强调元素、选中态 |
| **主色深 Primary Dark** | `#36B5AC` | (54, 181, 172) | 按钮按下态、主色 hover |
| **天蓝 Sky Blue** | `#87CEEB` | (135, 206, 235) | 顶部渐变、装饰元素 |
| **天蓝深 Sky Dark** | `#5BAFE0` | (91, 175, 224) | 渐变终止色 |

### 60/30/10 配色规则

| 比例 | 角色 | 色值 | 具体应用 |
|------|------|------|----------|
| **60% 主导色** | 背景 | `#FFFFFF` 白色 | 场景背景、内容区域背景 |
| **30% 辅助色** | 面板/卡片 | `#F0F9F7` 薄荷白 | 房间卡片背景、信息面板、输入框背景 |
| **10% 强调色** | 交互重点 | `#4ECDC4` 青绿 | 仅用于以下元素（见下方列表） |

### 强调色严格限定

`#4ECDC4` 仅用于：
- 微信登录按钮背景
- "加入房间"按钮背景
- "创建房间"按钮背景
- 房间状态"等待中"标签背景
- 选中态下划线/边框
- 下拉刷新指示器

### 语义色

| 语义 | 色值 | 用途 |
|------|------|------|
| 成功 Success | `#52C41A` | 操作成功提示 |
| 警告 Warning | `#FAAD14` | 房间即将满员提示 |
| 错误 Danger | `#FF4D4F` | 操作失败、网络错误 |
| 信息 Info | `#1890FF` | 普通提示信息 |

### 文字色

| 角色 | 色值 | 用途 |
|------|------|------|
| 主文字 | `#1A1A2E` | 标题、正文主要内容 |
| 次文字 | `#666666` | 副标题、说明文字 |
| 弱文字 | `#999999` | 时间戳、辅助标签 |
| 反白文字 | `#FFFFFF` | 按钮上的文字、深色背景上的文字 |
| 禁用文字 | `#CCCCCC` | 不可用状态 |

---

## 6. 场景规格

### 6.1 登录场景（LoginScene）

**布局描述：**
全屏品牌欢迎页，从上至下：卡通插画背景覆盖全屏 → 游戏 Logo 居中偏上 → 游戏标语 → 底部微信登录按钮。

**层级结构：**
```
LoginScene
├── bg_layer（背景层）
│   ├── bg_illustration（卡通插画，全屏 Sprite）
│   └── bg_overlay（半透明白色渐变遮罩，底部 → 中部）
├── content_layer（内容层）
│   ├── logo_node
│   │   ├── game_logo（游戏 Logo Sprite，宽 280px）
│   │   └── game_title（cc.Label "欢乐对战"，Display 48px, Bold, #1A1A2E）
│   └── slogan_label（cc.Label "和好友一起，快乐无限！"，Body 24px, #666666）
├── action_layer（操作层）
│   └── btn_wechat_login（微信登录按钮）
│       ├── wechat_icon（微信图标 Sprite 36×36px，白色）
│       └── btn_label（cc.Label "微信登录"，Subheading 28px, Bold, #FFFFFF）
└── loading_layer（加载层，默认隐藏）
    └── loading_spinner（旋转动画节点）
```

**关键元素属性：**

| 元素 | 尺寸 | 位置 | 样式 |
|------|------|------|------|
| bg_illustration | 720×1280 | 全屏铺满 | 卡通风格天空+草地+云朵插画 |
| bg_overlay | 720×640 | 底部对齐 | 白色渐变，alpha 从 0(顶) → 200(底) |
| game_logo | 280×280 | 水平居中，Y=320（距顶部 40%） | 卡通风格游戏图标 |
| game_title | 自适应 | logo 下方间距 16px | Display 48px, Bold |
| slogan_label | 自适应 | title 下方间距 12px | Body 24px, Regular, #666666 |
| btn_wechat_login | 560×96 | 水平居中，距底部安全区 80px | 圆角 48px，背景 #4ECDC4，阴影 |
| loading_spinner | 64×64 | 屏幕正中 | 白色圆环旋转动画 |

**交互行为：**

| 交互 | 行为 |
|------|------|
| 点击微信登录 | 按钮缩放至 0.95 → 恢复 1.0；调用微信登录 API；按钮文字变为"登录中..."并禁用；显示 loading_spinner |
| 登录成功 | 淡出当前场景（0.3s），切换到 LobbyScene |
| 登录失败 | 按钮恢复可用；隐藏 loading_spinner；底部弹出 Toast 提示错误信息（2s 后自动消失） |
| 网络超时 | 5 秒超时，提示"网络连接超时，请检查网络后重试" |

**状态：**

| 状态 | 表现 |
|------|------|
| 默认 | 显示完整欢迎页，登录按钮可用 |
| 加载中 | 按钮禁用 + 文字变更 + spinner 显示 |
| 错误 | Toast 提示 + 按钮恢复 |

---

### 6.2 大厅场景（LobbyScene）

**布局描述：**
顶部标题栏 + 用户信息区 → 操作区（创建房间按钮）→ 房间列表（ScrollView）。整体为从上到下的单列布局。

**层级结构：**
```
LobbyScene
├── bg_layer
│   └── bg_solid（纯白背景 #FFFFFF）
├── header（顶部栏，高 120px）
│   ├── title_label（cc.Label "游戏大厅"，Heading 36px, Bold, #1A1A2E）
│   └── user_info_node
│       ├── avatar_sprite（用户头像，64×64，圆形遮罩）
│       └── nickname_label（cc.Label，Label 20px, #666666）
├── action_bar（操作区，高 96px，padding md）
│   └── btn_create_room（创建房间按钮）
│       ├── icon_plus（+ 图标 Sprite，28×28，白色）
│       └── btn_label（cc.Label "创建房间"，Body 24px, Bold, #FFFFFF）
├── room_list_section
│   ├── section_header
│   │   ├── section_title（cc.Label "房间列表"，Subheading 28px, Bold, #1A1A2E）
│   │   └── room_count_label（cc.Label "共 N 个房间"，Caption 16px, #999999）
│   └── room_scroll_view（cc.ScrollView，垂直滚动）
│       └── content_node（cc.Layout，垂直排列）
│           └── room_card_prefab × N（房间卡片预制体）
├── empty_state（默认隐藏，房间为空时显示）
│   ├── empty_illustration（空状态插画，240×240）
│   ├── empty_title（cc.Label "还没有房间"，Subheading 28px, Bold, #1A1A2E）
│   └── empty_desc（cc.Label "创建一个房间，邀请好友一起玩吧！"，Body 24px, #999999）
├── loading_state（默认隐藏）
│   └── skeleton_cards × 3（骨架屏卡片）
├── error_state（默认隐藏）
│   ├── error_icon（错误图标，80×80）
│   ├── error_title（cc.Label "加载失败"，Subheading 28px, Bold, #1A1A2E）
│   ├── error_desc（cc.Label "网络不太给力，请稍后再试"，Body 24px, #999999）
│   └── btn_retry（重试按钮）
└── toast_layer（Toast 消息层）
```

**房间卡片预制体（RoomCard）：**

```
room_card（680×160，圆角 16px，背景 #F0F9F7，底部 1px 边框 #E8E8E8）
├── left_section（头像区，宽 80px）
│   └── owner_avatar（房主头像，56×56，圆形遮罩）
├── center_section（信息区，Flex 1）
│   ├── top_row（水平排列）
│   │   ├── room_name（cc.Label，Body 24px, Bold, #1A1A2E，最大宽度 320px，CLAMP）
│   │   └── mode_tag（游戏模式标签，背景 #E6F7F5，文字 #4ECDC4，Caption 16px，圆角 8px，padding 8×4）
│   ├── middle_row（水平排列，间距 xs）
│   │   ├── owner_name（cc.Label "房主: xxx"，Label 20px, #666666）
│   │   └── create_time（cc.Label "3分钟前"，Caption 16px, #999999）
│   └── bottom_row
│       └── player_count（cc.Label "2/4 人"，Label 20px, #666666）
└── right_section（状态区，宽 100px，垂直居中）
    └── status_tag（房间状态标签）
        - 等待中：背景 #4ECDC4，文字 #FFFFFF，Label 20px
        - 游戏中：背景 #FAAD14，文字 #FFFFFF，Label 20px
        - 已满员：背景 #999999，文字 #FFFFFF，Label 20px
```

**关键元素属性：**

| 元素 | 尺寸 | 样式 |
|------|------|------|
| header | 720×120 | 背景白色，底部 1px #E8E8E8 分割线 |
| avatar（用户） | 64×64 | 圆形裁剪，2px #4ECDC4 描边 |
| btn_create_room | 680×80 | 圆角 40px，背景 #4ECDC4，居中，阴影(0,4,12,rgba(78,205,196,0.3)) |
| room_scroll_view | 680×(屏高-header-action_bar-section_header-安全区) | 弹性滚动，回弹效果 |
| room_card | 680×160 | 圆角 16px，背景 #F0F9F7 |
| skeleton_card | 680×160 | 圆角 16px，背景 #F0F0F0，闪烁动画 |

**交互行为：**

| 交互 | 行为 |
|------|------|
| 进入场景 | 显示骨架屏 → 请求 `GET /api/rooms` → 成功后替换为真实卡片列表 |
| 下拉刷新 | ScrollView 顶部下拉超过 80px 触发刷新，显示青绿色圆形 loading 指示器 |
| 上拉加载 | ScrollView 滚动到底部触发分页加载，底部显示"加载更多..."文字 |
| 点击房间卡片 | 卡片背景色变为 #E0F2F0（0.1s），切换到 RoomDetailScene，传递 roomId |
| 点击创建房间 | 按钮缩放至 0.95 → 恢复 → 弹出创建房间弹窗（Phase 3 范围外，预留接口） |
| 点击重试 | 重新请求房间列表 |
| 无房间 | 隐藏列表，显示 empty_state 空状态 |
| 网络错误 | 隐藏列表，显示 error_state |

**骨架屏规格：**
- 3 张骨架卡片，与 room_card 同尺寸
- 背景 `#F0F0F0`，前景闪烁条 `#E0E0E0`
- 闪烁动画：opacity 在 0.3–1.0 之间循环，周期 1.2s，ease-in-out

---

### 6.3 房间详情场景（RoomDetailScene）

**布局描述：**
顶部返回导航 + 房间标题 → 房间信息面板 → 玩家列表 → 底部操作按钮。

**层级结构：**
```
RoomDetailScene
├── bg_layer
│   └── bg_solid（纯白背景 #FFFFFF）
├── nav_bar（顶部导航栏，高 88px）
│   ├── btn_back（返回按钮，88×88 触控区）
│   │   └── icon_back（返回箭头 Sprite，32×32，#1A1A2E）
│   └── nav_title（cc.Label "房间详情"，Subheading 28px, Bold, #1A1A2E）
├── room_info_panel（房间信息面板）
│   ├── room_name（cc.Label，Heading 36px, Bold, #1A1A2E）
│   ├── info_grid（2列网格布局）
│   │   ├── info_item: 房主
│   │   │   ├── owner_avatar（40×40，圆形）
│   │   │   └── owner_name（Label 20px, #666666）
│   │   ├── info_item: 模式
│   │   │   ├── mode_icon（24×24）
│   │   │   └── mode_label（Label 20px, #666666）
│   │   ├── info_item: 人数
│   │   │   ├── people_icon（24×24）
│   │   │   └── count_label（Label 20px, #666666, "2/4 人"）
│   │   └── info_item: 状态
│   │       ├── status_dot（12×12 圆点，颜色随状态变化）
│   │       └── status_label（Label 20px, 颜色随状态变化）
│   └── create_time（Caption 16px, #999999, "创建于 3 分钟前"）
├── player_section
│   ├── section_title（cc.Label "玩家列表"，Subheading 28px, Bold, #1A1A2E）
│   ├── player_grid（cc.Layout 网格，2列）
│   │   └── player_slot × maxPlayers
│   │       ├── 已加入：avatar(80×80) + nickname(Label 20px) + 房主标识(可选)
│   │       └── 空位：虚线边框 80×80 圆 + "等待加入"(Caption 16px, #CCCCCC)
│   └── player_count_label（Label 20px, #999999, "2/4 位玩家已加入"）
├── bottom_bar（底部操作栏，高 120px，背景白色 + 顶部阴影）
│   └── btn_join_room（加入房间按钮）
│       └── btn_label（cc.Label "加入房间"，Subheading 28px, Bold, #FFFFFF）
├── loading_overlay（全屏加载遮罩，默认隐藏）
│   ├── mask（半透明黑色 alpha=100）
│   └── loading_spinner（旋转动画 64×64）
└── toast_layer
```

**关键元素属性：**

| 元素 | 尺寸 | 样式 |
|------|------|------|
| nav_bar | 720×88 | 白色背景，底部 1px #E8E8E8 分割线 |
| room_info_panel | 680×auto | 圆角 16px，背景 #F0F9F7，内边距 md(16px)，margin 水平 20px |
| player_slot（已加入） | 316×120 | 白色背景，圆角 12px，内边距 sm(12px) |
| player_slot（空位） | 316×120 | 透明背景，2px 虚线边框 #CCCCCC，圆角 12px |
| btn_join_room | 680×88 | 圆角 44px，背景 #4ECDC4，居中 |
| btn_join_room（禁用） | 同上 | 背景 #CCCCCC，文字 #FFFFFF |

**交互行为：**

| 交互 | 行为 |
|------|------|
| 进入场景 | 请求 `GET /api/rooms/{id}`，显示 loading_overlay → 数据加载后渲染 |
| 点击返回 | 淡出过渡（0.2s），返回 LobbyScene |
| 点击加入房间 | 按钮缩放动画 → 显示 loading_overlay → `POST /api/rooms/{id}/join` |
| 加入成功 | Toast "加入成功！" → 按钮变为"已加入"禁用态 → 建立 WebSocket 连接 |
| 加入失败（满员） | Toast "房间已满，请选择其他房间" → 返回大厅 |
| 加入失败（网络） | Toast "网络错误，请重试" → 隐藏 loading |
| 房间不存在 | 显示 error_state → "房间已解散" → 2s 后自动返回大厅 |
| 实时更新 | WebSocket 推送玩家加入/离开事件，实时更新 player_grid |

**按钮状态矩阵：**

| 条件 | 按钮文字 | 背景色 | 可用 |
|------|----------|--------|------|
| 可加入 | "加入房间" | `#4ECDC4` | 是 |
| 已满员 | "房间已满" | `#CCCCCC` | 否 |
| 已加入 | "已加入" | `#CCCCCC` | 否 |
| 游戏中 | "游戏进行中" | `#FAAD14` | 否 |
| 加载中 | "加入中..." | `#36B5AC` | 否 |

---

## 7. 文案合约

所有面向用户的文案使用简体中文。

### 按钮文案

| 元素 | 文案 |
|------|------|
| 微信登录按钮 | 微信登录 |
| 创建房间按钮 | 创建房间 |
| 加入房间按钮 | 加入房间 |
| 重试按钮 | 重新加载 |
| 返回按钮 | （无文字，纯图标箭头） |

### 空状态文案

| 场景 | 标题 | 描述 |
|------|------|------|
| 房间列表为空 | 还没有房间 | 创建一个房间，邀请好友一起玩吧！ |

### 加载状态文案

| 场景 | 文案 |
|------|------|
| 登录中 | 登录中... |
| 房间列表加载 | （骨架屏，无文字） |
| 加入房间中 | 加入中... |
| 分页加载 | 加载更多... |
| 全部加载完 | — 没有更多了 — |

### 错误状态文案

| 场景 | 标题 | 描述 |
|------|------|------|
| 网络错误（通用） | 加载失败 | 网络不太给力，请稍后再试 |
| 登录失败 | 登录失败 | 微信授权失败，请重新尝试 |
| 网络超时 | 连接超时 | 网络连接超时，请检查网络后重试 |
| 加入失败（满员） | — | 房间已满，请选择其他房间 |
| 加入失败（不存在） | — | 房间已解散 |
| 加入失败（网络） | — | 网络错误，请重试 |

### Toast 消息文案

| 场景 | 文案 | 时长 |
|------|------|------|
| 加入成功 | 加入成功！ | 1.5s |
| 创建成功 | 房间创建成功！ | 1.5s |
| 复制房间号 | 已复制房间号 | 1.5s |
| 所有错误 Toast | （见上方错误文案） | 2s |

---

## 8. 动画与转场

### 场景转场

| 转场 | 动画 | 时长 | 缓动 |
|------|------|------|------|
| Login → Lobby | 淡出淡入（cc.tween alpha） | 0.3s | ease-out |
| Lobby → RoomDetail | 右滑入（从右侧 720px 滑入） | 0.25s | ease-out |
| RoomDetail → Lobby | 左滑出（向右侧 720px 滑出） | 0.2s | ease-in |

**实现方式：** 使用 Cocos Creator `cc.tween` API，不使用场景切换自带动画。每个场景作为独立 Scene 资源，通过 `cc.director.loadScene` 加载，在场景 `onLoad` 中播放入场动画。

### 按钮反馈

| 交互 | 动画 |
|------|------|
| 按下（touch start） | `cc.tween(node).to(0.08, { scale: new Vec3(0.95, 0.95, 1) })` |
| 松开（touch end） | `cc.tween(node).to(0.08, { scale: new Vec3(1, 1, 1) })` |
| 取消（touch cancel） | 同松开 |

### 加载动画

| 元素 | 动画 |
|------|------|
| loading_spinner | 持续旋转，`cc.tween(node).by(1.0, { angle: -360 }).repeatForever()` |
| 骨架屏闪烁 | opacity 在 77–255 之间循环，`cc.tween(node).to(0.6, {opacity:77}).to(0.6, {opacity:255}).repeatForever()` |
| 下拉刷新指示器 | 圆形进度 + 旋转，下拉距离映射旋转角度 |

### 列表动画

| 元素 | 动画 |
|------|------|
| 房间卡片首次加载 | 从下方 30px 渐入，stagger 间隔 0.05s，duration 0.2s |
| 卡片点击态 | 背景色 tween 至 #E0F2F0（0.1s） |
| 新房间插入 | 从顶部滑入，高度从 0 展开至 160px（0.25s） |

---

## 9. 资源需求清单

### 插画资源

| 资源名 | 尺寸 | 说明 |
|--------|------|------|
| bg_login_illustration | 720×1280 | 登录页全屏背景插画：卡通风格天空、云朵、草地、小动物 |
| img_empty_room | 240×240 | 空房间列表插画：卡通小人物独坐，风格轻松可爱 |
| img_error | 80×80 | 错误状态图标：卡通风格感叹号或断开的连接 |

### 图标资源（Sprite，统一 @2x 导出）

| 图标名 | 尺寸 | 说明 |
|--------|------|------|
| icon_wechat | 36×36 | 微信 Logo，白色版本 |
| icon_back | 32×32 | 返回箭头，#1A1A2E |
| icon_plus | 28×28 | 加号，白色版本 |
| icon_people | 24×24 | 人数图标，#666666 |
| icon_mode | 24×24 | 游戏模式图标，#666666 |
| icon_time | 24×24 | 时间图标，#999999 |
| icon_crown | 24×24 | 房主标识皇冠，#FAAD14 |
| icon_refresh | 28×28 | 刷新图标，#4ECDC4 |

### 通用资源

| 资源名 | 说明 |
|--------|------|
| game_logo | 游戏 Logo，280×280，卡通风格 |
| avatar_default | 默认头像，80×80，圆形卡通人物剪影 |
| sprite_loading_ring | 加载圆环，64×64，白色 |
| 9-slice: card_bg | 卡片背景九宫格图，圆角 16px，#F0F9F7 |
| 9-slice: btn_primary | 主按钮背景九宫格图，圆角 44px，#4ECDC4 |
| 9-slice: btn_disabled | 禁用按钮背景九宫格图，圆角 44px，#CCCCCC |
| 9-slice: tag_bg | 标签背景九宫格图，圆角 8px |

### 字体资源

| 资源名 | 格式 | 说明 |
|--------|------|------|
| NotoSansSC-Regular | .ttf | 思源黑体常规 |
| NotoSansSC-Bold | .ttf | 思源黑体粗体 |

---

## 10. Checker 签核

- [ ] 维度 1 文案合约：PASS — 所有按钮、空状态、错误状态、Toast 文案均已定义
- [ ] 维度 2 视觉规格：PASS — 三个场景的布局、层级、尺寸均已明确
- [ ] 维度 3 色彩合约：PASS — 60/30/10 比例已定义，强调色限定列表已列出，语义色完整
- [ ] 维度 4 字体排版：PASS — 6 个角色定义，含 cc.Label 参数
- [ ] 维度 5 间距规格：PASS — 7 级间距比例，所有值为 4 的倍数
- [ ] 维度 6 平台安全：PASS — Cocos Creator 内置组件，无第三方注册表风险

**审批状态：** pending

---

*Phase: 03-frontend-ui*
*UI-SPEC created: 2026-04-03*
*Source: CONTEXT.md decisions (15), REQUIREMENTS.md, ROADMAP.md*
