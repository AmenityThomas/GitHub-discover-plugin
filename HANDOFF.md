# GitHub Discover · Part 5 精简交接

更新：2026-12-05。**Part 5 已完成，当前 v0.1.2；下一正式版目标 v1.0.0**。manifest/package 仍为 0.1.2，AI 尚未实现，本次只更新规划。使用说明见 [README](README.md)，协议与数据流见 [架构说明](ARCHITECTURE.md)。

## 接手必读

- 项目：`E:\网页插件\GitHub-discover-plugin`。仅修改本项目，保留 README 顶部用户简介与动机。
- 原生 JS/CSS、Manifest V3、零后端/运行时依赖、无需构建；Chrome 116+，开发检查 Node.js 20+。
- 本次开始时工作区干净，HEAD `08d1aea`（part5 苹果外观+日推bug修复），本地跟踪状态为 `main...origin/main`；未联网核实远端。Part 5 已提交，本次 README/HANDOFF 规划修改尚未提交。新会话先查 `git status` / 提交记录，不覆盖新工作，不自动提交或发布。
- 用户明确要求：**不要清理已完成代码，只清理开发遗留的无用缓存**。此前收尾仅补充关键边界注释；本次只更新文档，功能代码保持。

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
- 引入 AI Key/GitHub Token 前先收窄 Popup/Options 的 `storage.local.get(null)`。后台受控保存/使用密钥；Options 仅提交新密钥和读取配置状态，不回填已保存密钥。必须显式增加受限 Options/分析页消息白名单，不能为 AI 或 Content Script 放开全部存储/任意抓取。

## 验证与缓存清理状态

- 本轮收尾复验：46 项单元测试、`npm run check`、`npm run test:dom`、`git diff --check` 通过。DOM 检查使用真实浏览器和 `tests/fixtures/trending-2026-12-05.html`，无需第三方包；可用 `CHROMIUM_PATH` 指定浏览器。
- 实际扩展验证：联网、旧搜索缓存恢复、HTTP/异常 HTML/非 HTML/网络失败降级、双来源失败；两种外观与亮暗主题、三 Tab、收藏/反馈、保存失败/跨窗口同步。正常与 175% 工具栏分别为 420×514 / 420×257；Options 375px 无横向溢出。
- 使用独立 Edge/Chromium + 本机 Playwright；未操作用户日常 Chrome 配置，未实测 macOS 或屏幕阅读器。上述联网/UI 记录来自 Part 5 实施，本轮注释/文档收尾未重新跑整套联网/UI。
- `.local-artifacts/` 已被 Git 忽略；保留截图、验证脚本、结果 JSON、HTML 样例。正式 DOM 回归在 `scripts/test-dom.mjs`、`tests/trending.browser.js`。
- **缓存删除未完成**：已确认历史测试浏览器退出；递归删除独立测试 profile、Part 1 下载缓存与临时日志被自动审批以“策略阻止”拒绝，未删任何目标，不能写成已释放空间。待清理清单见 `.local-artifacts/cleanup-pending-2026-12-05.json`；不删除源码、截图、脚本、测试样例或日常浏览器/扩展数据，不绕过限制。

## 下一步：面向 v1.0.0 的 AI 主线

用户最新要求优先于旧 Part 6 刷新模式安排：**增加 AI API 配置入口、分析项目的 AI Copilot，并在每张项目卡片下方呈现 AI 简短摘要**。完整产品计划见 README，以下为开发执行摘要。

1. **API 接入**：Options 配置启用开关、Base URL、模型、API Key，保存/替换/清除/测试连接。首期建议一种 OpenAI 兼容协议，实际供应商/模型与接口契约需核实；AI Key 与 GitHub Token 分开。先完成密钥读取隔离和后台受限消息，再调整 host permissions/CSP；仅向用户批准的服务目标发请求，拒绝跨源重定向泄露凭据。
2. **卡片摘要**：推荐/收藏/趋势的每张卡片下方有独立 AI 区域，默认中文 1–2 句、约 60–120 字，说明用途/对象/亮点，保留原描述。AI 默认关闭；启用后默认点击生成，可单独启用按可见卡片排队的自动摘要。状态覆盖未配置/未生成/生成中/成功/失败/离线缓存；无密钥不调用、不伪造结果。
3. **项目 Copilot**：卡片“AI 分析”打开该仓库的详细分析，可继续问答；优先用扩展内部独立页面承载长内容，Popup 保持短摘要。输入为仓库元信息/topics/按需 README 摘录及用户问题，展示参考链接、AI 标识与时间；资料不足就说明，不把推测或 README 声称当作已验证事实。此 Copilot 不是 GitHub Copilot 集成。
4. **缓存与预算**：AI 结果/对话独立于趋势和收藏快照，缓存键含仓库身份、资料指纹、服务/模型、输出语言与提示版本；同任务去重、并发/重试有上限，支持重新生成与清缓存。不得因打开 Popup 或切 Tab 重复扣费；明确任务取消、切换配置和 Service Worker 重启后的恢复行为，避免永久“生成中”。收藏资料与实时资料分清来源。
5. **隐私与内容边界**：仍零自建后端，但 AI 请求会向用户选定服务发送必要项目资料/问题/上下文，配置页需说明目标、发送范围和费用。默认不发送完整偏好/收藏列表/反馈/无关浏览数据。密钥不入日志、提示词、缓存或 Content Script；本地存储不宣称加密。README/模型输出均视为不可信文本，不能触发工具执行、读取密钥或任意网络访问；输出使用安全文本/受控渲染。
6. **v1.0.0 验收与发布准备**：真实 API 和模型输出、错误密钥/限流/超时/离线、缓存失效/去重/取消/重启恢复、升级不丢数据、两种外观和亮暗、420px/短屏/175% 真工具栏、键盘与无 AI 回退。基础检查仍为 npm test / npm run check / npm run test:dom / git diff --check，并补必要 AI 行为测试。完成后更新架构/隐私/README/交接，验收通过才同步 manifest/package 到 1.0.0、准备安装包与正式版本说明；本次未发布。

供应商、具体模型和默认预算尚未由用户指定；上述默认交互为建议设计，实施前可依据可用接口收敛，真实凭据缺失时说明验证限制，不伪称已实测。

原刷新模式（24h/手动）、GitHub Token、页面语言/topics 关联推荐保留为 AI 主线之后的待办，发布前确定是否纳入 v1.0.0，不能自动删除需求或宣称已实现。当前 ARCHITECTURE.md 仅描述 v0.1.2，实现 AI 时更新。

## 新会话起始提示

> 继续 GitHub Discover，目标下一正式版 v1.0.0。先读 HANDOFF.md、README.md 的 v1.0.0 计划及 ARCHITECTURE.md，检查 git status / git log。当前运行版 v0.1.2，Part 5 已提交到 08d1aea；最新文档规划未提交。优先实现 AI API 配置入口、每张项目卡片下方的简短 AI 摘要，以及支持项目分析和追问的 AI Copilot。先处理密钥存储隔离、受限后台消息、目标域名权限/CSP，再做摘要缓存/队列/状态和详细分析页。AI 默认关闭，启用后默认点击生成，自动摘要单独开启；基础发现和收藏无需 AI 仍能使用。保留既有数据与原榜口径、420px/短屏、GitHub/Apple 外观；只清无用开发缓存，不清已完成代码。刷新模式、GitHub Token、页面注入保留后续待办。完成必要单元/DOM/真实 API 与实际工具栏验证，更新文档并诚实注明限制；验收后再升至 1.0.0，未经指示不自动提交、推送或发布。
