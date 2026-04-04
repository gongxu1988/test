---
phase: quick-260404-ebu-frontend-game-json
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - .planning/PROJECT.md
  - .planning/STATE.md
  - .planning/phases/03-frontend-ui/03-RESEARCH.md
  - .planning/phases/05-deployment-testing/05-CONTEXT.md
  - .planning/phases/05-deployment-testing/05-VERIFICATION.md
autonomous: true
requirements: [QUICK-260404]

must_haves:
  truths:
    - "后续执行者能从仓库文档直接看出 frontend 是 Cocos Creator 管理的微信小游戏工程，而不是标准 game.json/game.js 入口布局。"
    - "仓库中与前端结构相关的计划和研究文档不再把 game.json 作为当前项目的配置前提。"
    - "部署与验证说明明确引用 frontend/project.config.json、frontend/project.private.config.json、frontend/tsconfig.json 作为当前结构证据。"
  artifacts:
    - path: ".planning/PROJECT.md"
      provides: "全局项目描述中的前端结构事实锚点"
      contains: "project.config.json"
    - path: ".planning/phases/03-frontend-ui/03-RESEARCH.md"
      provides: "移除 game.json 假设后的前端研究结论"
      contains: "不需要新增 game.json"
    - path: ".planning/phases/05-deployment-testing/05-VERIFICATION.md"
      provides: "基于现有 frontend 工程配置的上传验证步骤"
      contains: "project.private.config.json"
  key_links:
    - from: ".planning/phases/05-deployment-testing/05-CONTEXT.md"
      to: "frontend/project.config.json"
      via: "Canonical References 中的真实项目配置文件引用"
      pattern: "frontend/project\\.config\\.json"
    - from: ".planning/phases/05-deployment-testing/05-VERIFICATION.md"
      to: "frontend/project.private.config.json"
      via: "前端上传步骤说明微信开发者工具应直接打开 frontend 工程"
      pattern: "project\\.private\\.config\\.json"
---

<objective>
修正仓库中关于 frontend 项目结构的错误假设，使后续计划、验证和部署说明都基于当前真实的 Cocos Creator + 微信开发者工具工程布局，而不是假设存在标准微信小游戏 `game.json` 入口。

Purpose: 避免后续执行者误改前端结构、错误要求新增 `game.json`/`game.js`/`app.js`，并让部署说明与仓库现状一致。
Output: 一组被纠偏的项目文档与执行说明，统一指向 `frontend/project.config.json`、`frontend/project.private.config.json`、`frontend/tsconfig.json` 和现有 `assets/scripts/**/*.ts` 结构。
</objective>

<execution_context>
@/Users/gongxu/.codex/get-shit-done/workflows/execute-plan.md
@/Users/gongxu/.codex/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/PROJECT.md
@.planning/ROADMAP.md
@frontend/project.config.json
@frontend/project.private.config.json
@frontend/tsconfig.json
@.planning/phases/03-frontend-ui/03-RESEARCH.md
@.planning/phases/05-deployment-testing/05-CONTEXT.md
@.planning/phases/05-deployment-testing/05-VERIFICATION.md

<evidence>
Current frontend structure evidence from the repository:

From frontend/project.config.json:
```json
{
  "compileType": "game",
  "appid": "wxc85d07ba364deca1"
}
```

From frontend/project.private.config.json:
```json
{
  "projectname": "frontend",
  "libVersion": "3.15.1"
}
```

From frontend/tsconfig.json:
```json
{
  "include": ["assets/scripts/**/*.ts"],
  "exclude": ["node_modules", "library", "temp", "build"]
}
```

Repository scan result:
- No tracked `frontend/game.json`
- No tracked `frontend/game.js`
- No tracked `frontend/app.js`
- Existing code lives under `frontend/assets/scripts/**`
</evidence>
</context>

<tasks>

<task type="auto">
  <name>Task 1: 校正全局项目说明中的 frontend 结构事实</name>
  <files>.planning/PROJECT.md, .planning/STATE.md, .planning/phases/05-deployment-testing/05-CONTEXT.md</files>
  <action>
    更新全局与下游上下文文档，使其明确描述当前 frontend 结构：
    - 前端是 Cocos Creator 管理的微信小游戏工程，仓库内的结构证据是 `frontend/project.config.json`、`frontend/project.private.config.json`、`frontend/tsconfig.json`
    - TypeScript 源码位于 `frontend/assets/scripts/**/*.ts`
    - 当前仓库不应假设存在标准微信小游戏入口文件 `game.json`、`game.js`、`app.js`

    在 `.planning/phases/05-deployment-testing/05-CONTEXT.md` 的 Canonical References 中补上上述 3 个 frontend 配置文件，确保后续 agent 先看真实工程配置再做部署判断。

    保留已有阶段决策和历史结论，不重写业务决策；只增加或替换会误导执行者的结构描述。
  </action>
  <verify>
    <automated>rg -n "project\\.config\\.json|project\\.private\\.config\\.json|assets/scripts/\\*\\*/\\*\\.ts|game\\.json|game\\.js|app\\.js" .planning/PROJECT.md .planning/STATE.md .planning/phases/05-deployment-testing/05-CONTEXT.md</automated>
  </verify>
  <done>全局文档和部署上下文都锚定到真实 frontend 结构，并且显式说明不要基于标准小游戏入口文件做实现或规划。</done>
</task>

<task type="auto">
  <name>Task 2: 移除 research 与验证步骤里的 game.json 错误假设</name>
  <files>.planning/phases/03-frontend-ui/03-RESEARCH.md, .planning/phases/05-deployment-testing/05-VERIFICATION.md</files>
  <action>
    修正直接影响后续执行的旧文档：
    - 在 `.planning/phases/03-frontend-ui/03-RESEARCH.md` 中，把把环境区分或包体优化建立在 `game.json` 上的建议改为基于当前仓库事实的表达：优先引用 Cocos Creator 构建设置、现有 `ServerConfig`、以及微信开发者工具项目配置；如果需要新增入口文件，应标注为“未来显式结构变更”，而不是当前前提
    - 在 `.planning/phases/05-deployment-testing/05-VERIFICATION.md` 中，把前端上传/验证步骤写清楚：微信开发者工具应直接打开仓库中的 `frontend/` 工程，并以 `project.config.json` / `project.private.config.json` 作为项目配置依据，而不是寻找 `game.json`
    - 明确禁止在本 quick 修复中新增 `game.json`、`game.js`、`app.js`
  </action>
  <verify>
    <automated>! rg -n "game\\.json" .planning/phases/03-frontend-ui/03-RESEARCH.md .planning/phases/05-deployment-testing/05-VERIFICATION.md && rg -n "project\\.config\\.json|project\\.private\\.config\\.json|frontend/|ServerConfig" .planning/phases/03-frontend-ui/03-RESEARCH.md .planning/phases/05-deployment-testing/05-VERIFICATION.md</automated>
  </verify>
  <done>研究和验证文档只保留与当前 frontend 工程结构一致的说明，不再把 `game.json` 当作现状依赖。</done>
</task>

</tasks>

<verification>
- `frontend/project.config.json`、`frontend/project.private.config.json`、`frontend/tsconfig.json` 在目标文档中被明确引用为当前结构证据
- 目标文档不再把 `game.json`、`game.js`、`app.js` 描述为当前仓库已有或必须新增的前提
- 微信开发者工具导入/上传说明明确指向现有 `frontend/` 工程
</verification>

<success_criteria>
- 后续执行者阅读 `.planning` 文档时，不会再误判 frontend 为标准微信小游戏入口布局
- 当前仓库的真实前端结构被记录为：微信开发者工具配置文件 + Cocos Creator TS 脚本目录
- 本 quick 修复仅纠正文档和执行说明，不引入新的前端入口文件假设
</success_criteria>

<output>
After completion, create `.planning/quick/260404-ebu-frontend-game-json/260404-ebu-SUMMARY.md`
</output>
