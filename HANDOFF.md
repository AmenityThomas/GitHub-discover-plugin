# GitHub Discover · Part 1 交接

更新日期：2026-12-05。Part 1 已完成；本文是后续新会话的起点，下一阶段尚未开始。

## 项目与约束

- 目录：`E:\网页插件\GitHub-discover-plugin`；仅修改这个项目目录。
- 仓库：`https://github.com/AmenityThomas/GitHub-discover-plugin`。
- Manifest V3 + 原生 JavaScript ES Modules + CSS，无框架、无构建、无运行时 npm 依赖、无后端。
- Chrome 116+；Node.js 20+ 仅用于开发检查。MIT 许可见 `LICENSE.md`，Octicons 许可见 `assets/OCTICONS-LICENSE.txt`。
- 保留 README 顶部用户撰写的“简介”和“动机”，新增说明放在后面。
- 截至本次交接，Part 1 源码多数仍未被 Git 跟踪，README 有修改；没有代用户提交、推送或发布。新会话先检查 `git status`，不要重置或覆盖现有成果。

## 已完成 / 尚未实现

- 已完成：日榜抓取（最多 20 条）、官方 API 降级、项目卡片、手动刷新、缓存与离线浏览、数据时间、错误提示、亮暗主题、本地主题持久化。
- Popup 已重新设计：420px 宽，默认 600px 高，作者/项目名分层、长名称省略、提示可展开、单一列表滚动区域。
- 未实现：Options、Token、兴趣引导、个性化排序、“不感兴趣”、收藏和 GitHub 页面注入。当前只提供“热门趋势”，不要加入尚不可用的占位入口。

## 数据和模块

1. `background/service-worker.js` 统一处理安装、启动、alarm 和 Popup 消息。
2. `background/cache.js` 管理 24h TTL、并发刷新合并、成功后 60s / 失败后 5min 冷却；失败保留旧数据及时间。
3. `background/github.js` 优先抓取 `https://github.com/trending?since=daily`，经 `background/offscreen.*` 和 `shared/trending-parser.js` 使用 DOMParser 提取数据。
4. 日榜失败后用 `/search/repositories` 查询近 7 天新建项目，按累计 Star 降序。**它不是今日增长榜**；必须保留来源说明。Trending 本身也不是全站精确 24h 增速统计。
5. `shared/model.js` 统一数据格式、校验、去重和计数；`popup/popup.*` 负责展示与交互。更多细节见 `ARCHITECTURE.md`。

存储键：`discover.cache.v1`、`discover.attempt.v1`、`discover.theme`。仓库字段：`fullName/url/description/language/languageColor/stars/forks/todayStars`；无数值 ID 和 topics，未知计数为 `null`。

## 不要回退的实现细节

- 固定根节点宽度；不要加 `max-width: 100vw`，它曾使实际弹窗缩成窄条。高度逻辑 `fitPopupHeight()` 与 CSS 配合，保证小屏下底栏可见。
- Service Worker 没有 DOMParser；解析必须使用 offscreen，解析完关闭隐藏文档。
- 外部文本用 `textContent`，URL 从合法仓库名构造；请求不带 Cookie，不加载远程脚本。
- 存储设置为 `TRUSTED_CONTEXTS`，当前后台消息只允许 Popup。新增 Options/Content Script 时需要显式设计消息入口，Token 绝不能下发给网页或 Content Script。

## 加载与验证

- `chrome://extensions` → 开发者模式 → 加载已解压的扩展 → 选择项目根目录。改代码后重新加载扩展。不要双击 Popup HTML。
- `npm test`：16 项数据、降级、缓存、节流测试；`npm run check`：Manifest 引用、图标和 JS 语法；`git diff --check`：空白检查。
- 已做过：真实日榜获取；Edge/Chromium 实际 Popup；420×600 布局；高度受限及 175% 缩放；主题持久化；长文本；提示鼠标/键盘展开；离线保留卡片；API 降级与首次离线状态。
- 上述浏览器检查是人工/一次性自动验证，不是仓库内可重复运行的 E2E 套件。临时浏览器配置、脚本、截图和下载残留已移至 `.local-artifacts/part1/`，被 Git 忽略，正式代码不依赖它们。自动安全审查拦截了删除操作，因此仅做可恢复归档，没有释放这些文件的磁盘空间。
- UI 后续改动仍需验证真实工具栏弹窗。内置浏览器此前不可连接，测试使用本机 Edge + 已有 Playwright；归档脚本含机器专属路径，不能作为跨机器测试入口。

## 下一步建议（等待用户启动 Part 2）

1. **先做偏好设置 + 本地推荐排序**：增加 Options，语言多选/权重、关键词、排除项，独立偏好存储与纯函数评分；Popup 加“今日推荐”，原“热门趋势”保持源站顺序。先用现有语言、名称和描述字段，按需再补 topics，避免立即为 20 个仓库逐个发请求。
2. 增加首次选择 3–5 个领域的引导，以及可恢复的“不感兴趣”记录；仅在推荐视图应用降权/屏蔽，不破坏原始缓存。
3. 后续增加收藏（保存项目摘要以便离线浏览）、刷新频率和可选 PAT；如需稳定跟踪收藏或仓库重命名，再补官方仓库 ID。PAT 仅本地保存、仅后台发给 GitHub API。
4. 最后做 GitHub 首页/仓库页 3–5 条关联推荐面板，结合语言/topics、Shadow DOM 和页面内导航去重。

新会话可直接发送：**“请先阅读 HANDOFF.md、ARCHITECTURE.md 并检查现有代码。Part 1 已完成；开始 Part 2 的偏好设置和本地推荐排序，先给出简短实施步骤，再按确认范围开发。仅修改本项目，保留 README 用户原文。”**
