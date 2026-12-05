# GitHub Discover · Part 2 精简交接

更新：2026-12-05。Part 2 已完成并做过代码清理、关键注释和回归验证；版本 **0.2.0**。详细数据结构见 ARCHITECTURE.md，使用说明见 README.md。

## 接手必读

- 项目：`E:\网页插件\GitHub-discover-plugin`，仅修改本目录；保留 README 顶部用户原写的简介和动机。
- Manifest V3、原生 JS/CSS、无需构建、零后端/运行时依赖；Chrome 116+，开发检查用 Node.js 20+；MIT 许可。
- **先检查 git status**：当前 Part 2 有已修改文件及未跟踪的新源码，尚未提交/推送。不要 reset、clean 或覆盖已有工作。

## 已完成

- Part 1：日榜最多 20 条、官方搜索降级、项目卡片、24h 缓存、离线浏览、刷新冷却、亮暗主题。
- Part 2：Options 语言多选/权重 1–5、自定义语言、关键词、排除项、系统/亮/暗主题、恢复默认；今日推荐/热门趋势双视图、匹配原因、全排除空状态、设置即时同步。
- 独立本地评分：语言命中 `10 × 权重` + 每关键词 5 分；排除优先；同分保留原排名。仅使用缓存的名称、语言、完整描述，无 topics/同义词扩展；**热门趋势不应用偏好**。
- 设置入口已修复：旧 Manifest 未注册 Options 时，原生入口失败后直接打开固定内部设置页；两种方式均失败时提示重新加载。

## 模块与关键约束

- `background/*`：原有抓取、offscreen 解析、TTL/节流；`shared/preferences.js`：偏好清洗；`shared/recommendation.js`：纯函数评分；`options/*`：表单；`popup/*`：双视图。
- 存储键：`discover.cache.v1`、`discover.attempt.v1`、`discover.theme`、`discover.preferences.v1`。偏好与原缓存分离；每列表 ≤30 项、每项 ≤60 UTF-16 码元。
- **Popup 根节点固定 420px，不加 max-width:100vw，保留 fitPopupHeight()**。≤400px 高时用紧凑顶部布局；UI 改动必须测实际工具栏弹窗。
- 外部文本用 textContent，仓库 URL 从合法名称构造。storage 保持 TRUSTED_CONTEXTS；后台消息仍只允许 Popup，Options 直接读写自己的设置键。
- API 降级是近 7 天新建项目的累计 Star 排序，**不是今日增速**；保留来源说明。Trending 也不是全站精确 24h 增速统计。
- 新增 Token/Content Script 时必须显式设计消息边界，Token 仅后台使用；不要放开整个本地存储。

## 验证与清理

- 最新：`npm test` **23 项通过**、`npm run check` 通过、`git diff --check` 通过。
- 已用独立 Edge/Chromium + Playwright 验证真实 action Popup（420px、底栏可见）、Options 保存/重载、排序/排除、恢复默认、主题、键盘 Tabs、375px 设置页、旧 Manifest 设置入口回归；此前也通过 175% 缩放检查。未在用户 Chrome 正式版配置中手动复验。
- UI 使用测试数据及 Part 1 历史日榜快照；本阶段没有重新验证实时抓取，原抓取逻辑未改。
- `.local-artifacts/part2/` 保留脚本/截图和索引，全部被 Git 忽略；脚本依赖本机路径，不是正式可移植 E2E 套件。
- 清理时递归删除被自动审批检查以 `blocked by policy` 拦截；约 23 MB 临时浏览器配置/复现副本已改为可恢复归档至 `.local-artifacts/part2/archive/runtime-2026-12-05/`，**未释放磁盘空间**。Part 1 归档保留。

## 下一步（Part 3 建议范围）

1. **首次兴趣引导**：选择 3–5 个领域，映射到现有关键词；记录完成/跳过状态；已有偏好用户不强制重做，不覆盖其设置。
2. **可恢复的“不感兴趣”**：独立本地记录仓库键及相关特征；屏蔽该仓库、对同类项目降权，提供撤销/恢复；只影响今日推荐，不修改原缓存/热门趋势。
3. 后续再做收藏（保存摘要供离线浏览）、刷新模式、可选 PAT，按需补官方仓库 ID；最后做 GitHub 页面 3–5 条关联推荐、topics 和页面导航去重。

以上未实现项不要添加不可用的占位入口。Part 3 先给简短步骤，再按该阶段范围开发。

## 加载与新会话起点

`chrome://extensions` → 开发者模式 → 加载项目根目录。更新代码后点击扩展“重新加载”，确认 0.2.0，再打开弹窗；只关闭重开弹窗不会更新 Manifest。无需卸载，本地数据保留。

新会话可发送：**继续开发 GitHub Discover。请先阅读 HANDOFF.md 和 ARCHITECTURE.md，并检查 git status。Part 2 已完成，开始 Part 3：首次兴趣引导与可恢复的“不感兴趣”，先给简短实施步骤。仅修改本项目，保留 README 顶部原文、现有未提交工作、420px 弹窗及原榜顺序。完成后运行 npm test、npm run check，并验证实际工具栏弹窗。**
