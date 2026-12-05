# GitHub Discover · Part 5 精简交接

更新：2026-12-05。**Part 5 已完成，版本 v0.1.2**（manifest/package 均为 0.1.2）。使用说明见 [README](README.md)，协议与数据流见 [架构说明](ARCHITECTURE.md)。

## 接手必读

- 项目：`E:\网页插件\GitHub-discover-plugin`。仅修改本项目，保留 README 顶部用户简介与动机。
- 原生 JS/CSS、Manifest V3、零后端/运行时依赖、无需构建；Chrome 116+，开发检查 Node.js 20+。
- 当前 HEAD 为 `49aab4b`（part4 小补丁2）；**Part 5 修改仍未提交/推送**。新会话先 `git status`，不要覆盖已有修改，也不要自动提交或发布。
- 用户明确要求：**不要清理已完成代码，只清理开发遗留的无用缓存**。本轮仅补充关键边界注释，功能实现保持。

## 已完成与关键结论

- Part 1–4：日榜/API 降级、缓存与离线、偏好评分/排除、首次 3–5 领域引导、不感兴趣/恢复、本地独立收藏快照。
- Part 5：降级结果保留安全诊断 `{ stage, code, status? }`，Popup 折叠详情显示该快照的失败阶段与时间，兼容没有诊断的旧缓存。日榜 TTL 24h，搜索降级 TTL 1h；成功后 60 秒/失败后 5 分钟节流不变。过期不删除数据，双来源失败保留旧结果。
- 请求检查 HTTP、最终日榜 URL、HTML 类型和大小；offscreen 解析消息等待上限 10 秒，用后关闭。核心文件：`background/github.js`、`background/parse-in-offscreen.js`、`shared/diagnostics.js`、`shared/model.js`。
- **历史截图的具体故障未复现，不能宣称已定位其根因。** Part 5 实测真正加载的扩展请求返回 HTTP 200，offscreen 解析出 11 个真实仓库并关闭；已验证旧搜索缓存手动刷新恢复日榜。修复的是诊断丢失与降级缓存恢复过慢。
- 新增可选 Apple 简约外观，默认 GitHub 经典。独立键 `discover.appearance.v1` 为 `github/apple`，无效值回退 github；与 system/light/dark 主题独立。Options 本页预览，保存后跨窗口同步，失败/未保存表单受保护；不改数据或卡片状态。
- 外观实现：`shared/appearance.js`、`shared/apple-appearance.css`。已按用户要求使用 apple-design；[开源出处](https://github.com/dickwu/apple-design-skill) 为 Peilin Wu / dickwu、MIT，README 已致谢。技能仅开发期使用。

## 必须保持的边界

- Trending 不是全站精确 24h 增速；搜索是近 7 天新仓库累计 Star。今日新增只取源站明确字段，不能伪造或混用。
- Popup 根节点固定 **420px**，不加 `max-width:100vw`；保留 `fitPopupHeight()`、≤400px 短屏布局。UI 变更验证真正的工具栏弹窗。
- 收藏 `discover.favorite.v1:<小写owner/repo>` 每仓库独立键 + Web Locks；重复添加保留快照。收藏与推荐、反馈、缓存分离，不随抓取更新；身份暂不能跟踪更名。
- 偏好锁 `discover.preferences`；已有偏好不被引导覆盖，恢复默认不清反馈/收藏/引导。推荐/反馈不改原榜顺序、TTL。
- 外部文本用 `textContent`、仓库 URL 自行构造；保持 `TRUSTED_CONTEXTS`，后台消息仅允许 Popup，不接受任意抓取 URL。
- Token 前必须收窄 Popup/Options 的 `storage.local.get(null)`，避免 UI 读取 Token；页面注入前设计受限消息，不能直接放开存储访问。

## 验证与缓存清理状态

- 本轮收尾复验：46 项单元测试、`npm run check`、`npm run test:dom`、`git diff --check` 通过。DOM 检查使用真实浏览器和 `tests/fixtures/trending-2026-12-05.html`，无需第三方包；可用 `CHROMIUM_PATH` 指定浏览器。
- 实际扩展验证：联网、旧搜索缓存恢复、HTTP/异常 HTML/非 HTML/网络失败降级、双来源失败；两种外观与亮暗主题、三 Tab、收藏/反馈、保存失败/跨窗口同步。正常与 175% 工具栏分别为 420×514 / 420×257；Options 375px 无横向溢出。
- 使用独立 Edge/Chromium + 本机 Playwright；未操作用户日常 Chrome 配置，未实测 macOS 或屏幕阅读器。上述联网/UI 记录来自 Part 5 实施，本轮注释/文档收尾未重新跑整套联网/UI。
- `.local-artifacts/` 已被 Git 忽略；保留截图、验证脚本、结果 JSON、HTML 样例。正式 DOM 回归在 `scripts/test-dom.mjs`、`tests/trending.browser.js`。
- **缓存删除未完成**：已确认历史测试浏览器退出；递归删除独立测试 profile、Part 1 下载缓存与临时日志被自动审批以“策略阻止”拒绝，未删任何目标，不能写成已释放空间。待清理清单见 `.local-artifacts/cleanup-pending-2026-12-05.json`；不删除源码、截图、脚本、测试样例或日常浏览器/扩展数据，不绕过限制。

## 下一步安排

1. **Part 6：刷新模式（每 24h / 手动）**。先统一安装、启动、alarm、Popup 的自动刷新入口；默认保持自动模式。手动模式应禁止自动联网，包括无缓存与降级重试，保留按钮刷新及节流；保存模式不改数据时间/收藏。首次空状态需明确“点击刷新获取项目”，不要显示不可用占位。覆盖重启、模式切换、TTL/降级/离线、跨窗口同步。
2. **Part 7：可选 GitHub Token**。先完成 UI 存储读取隔离，再做安全保存/清除、后台 GitHub API 鉴权与限流提示；不记录或下发 Token，搜索仍有独立限额。
3. **Part 8：GitHub 页面关联推荐**。受限 Content Script 消息、当前仓库语言/topics 上下文、可收起 3–5 条面板、请求预算与缓存。继续零后端，保留两种外观与亮暗支持。

以上为后续计划，当前刷新模式、Token、页面注入均未实现。阶段编号不自动决定版本号。

## 新会话起始提示

> 继续 GitHub Discover Part 6。先读 HANDOFF.md、ARCHITECTURE.md 并检查 git status。当前 v0.1.2，Part 5 日榜诊断/恢复与 Apple 可选外观已完成，修改尚未提交。优先实现每 24h / 手动刷新模式，统一安装、启动、alarm 和 Popup 自动刷新判断，手动模式禁止自动联网但允许手动刷新。保留缓存/收藏/偏好/反馈、420px 与短屏布局、GitHub/Apple 两种风格、真实来源口径和冷却机制。仅修改本项目，保留 README 顶部原文；不要清理已完成代码。Token 与页面注入后置。运行 npm test、npm run check、npm run test:dom、git diff --check；UI 变更验证真实工具栏弹窗。更新 README/架构/交接并说明未验证项；未经指示不提交或推送。
