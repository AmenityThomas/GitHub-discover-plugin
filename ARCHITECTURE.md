# GitHub Discover · Part 5 架构

## 运行方式

原生 ES Modules，无需打包。Chrome 根据 `manifest.json` 加载 Service Worker，点击扩展图标时打开 Popup。没有 Content Script，没有后端，也不会修改 GitHub 页面。

## 模块职责

| 模块 | 职责 |
| --- | --- |
| `background/service-worker.js` | 安装/启动、定时检查、消息分发，委托 offscreen 解析器管理文档 |
| `background/parse-in-offscreen.js` | 创建/复用隐藏文档，解析消息 10 秒超时，用后关闭，分层错误 |
| `shared/diagnostics.js` | 白名单阶段/错误码与安全提示，不存原始异常、HTML 或跳转 URL |
| `shared/appearance.js` / `shared/apple-appearance.css` | 外观键与可选 Apple 亮暗样式 |
| `background/github.js` | GitHub 请求、超时、HTTP 错误处理、日榜到官方搜索的降级 |
| `background/cache.js` | 日榜 24h / 降级 1h TTL、并发合并、刷新冷却、失败保留缓存 |
| `background/offscreen.html/js` | 为 Service Worker 提供 DOMParser 环境，仅返回提取后的 JSON |
| `shared/trending-parser.js` | 按 `article.Box-row` 提取链接、描述、语言与各类计数 |
| `shared/model.js` | 规范化仓库、限制条数、安全链接、计数格式与缓存校验 |
| `shared/preferences.js` | 本地偏好键、列表去重/限长、权重与版本校验 |
| `shared/recommendation.js` | 无浏览器依赖的纯函数评分、排除和稳定排序，不修改输入 |
| `shared/keywords.js` | 共享关键词边界匹配，转义正则特殊字符 |
| `shared/interests.js` | 8 个入门领域词表、引导状态校验、3–5 个领域初始化 |
| `shared/feedback.js` | 独立仓库记录、特征识别、读取校验和有限降权 |
| `shared/favorites.js` | 独立收藏快照、规范化、按时间排序、重复添加保护 |
| `popup/popup.html/css/js` | 缓存优先展示、推荐/收藏/原榜切换、刷新、错误/降级状态、列表与主题 |
| `options/options.html/css/js` | 语言多选/权重、关键词/排除项、主题、校验和保存状态 |

## 数据流

```text
安装 / 浏览器启动 / 每小时 alarm / Popup 刷新
                      ↓
                Service Worker
                      ↓
        缓存检查、冷却检查、合并进行中的刷新
                      ↓
           GET GitHub Trending HTML
                      ↓
     offscreen 文档 + DOMParser → 规范化项目
                      │ 失败
                      └────→ GET /search/repositories
                                      ↓
                          规范化近期热门项目
                      ↓
            chrome.storage.local 缓存
                      ↓
                 Popup 卡片列表
```

Popup 先发送 `GET_STATE`，立即读取本地缓存。缓存缺失、过期或后台正在刷新时发送 `REFRESH`，等待后台任务完成。更新期间已有卡片继续可见，刷新按钮暂时禁用。后台使用同一个 Promise 合并重复请求，弹窗关闭不主动取消后台刷新。

缓存成功更新时，其他已打开的扩展页面可以通过 `chrome.storage.onChanged` 更新视图。

## 推荐数据流

```text
Options 表单 → 校验 → chrome.storage.local: discover.preferences.v1
                                      ↓ storage.onChanged
首次领域选择 → 初始化关键词（已有偏好不覆盖） ↗
不感兴趣 / 恢复 → 独立反馈记录                ↘
同一份原始缓存 → Popup → 今日推荐：排除/隐藏 → 评分/降权 → 稳定排序 → 匹配原因
                     └→ 热门趋势：直接使用原始顺序
```

偏好存储与趋势缓存分离，修改偏好不联网、不改缓存 TTL。推荐得分为语言匹配 `10 × 权重（1–5）` + 每个关键词命中 `5` 分。关键词搜索仓库名和完整描述，英文词边界、中文短语匹配、忽略大小写、先转义正则特殊字符；不扩展同义词，不获取 topics。排除先于评分，同分按原始索引稳定排序，零分仍显示。

Options 属于受信任扩展页面，直接读写限定的偏好/主题/外观键，不需要新增后台消息权限。后台入口仍只允许 Popup；没有新增 Content Script 或网络权限。保存失败保留输入，恢复默认需保存，其他窗口更改时不覆盖当前未保存表单。主题共用原键，支持 `light` / `dark` / `system`，缺省跟随系统。

## 消息约定

| 消息 | 接收者 | 返回 |
| --- | --- | --- |
| `{ target: 'background', type: 'GET_STATE' }` | Service Worker | 缓存、过期状态、错误、冷却时间、是否刷新中 |
| `{ target: 'background', type: 'REFRESH', force }` | Service Worker | 刷新完成或冷却中的相同状态；`force` 跳过 TTL，但不绕过节流 |
| `{ target: 'offscreen', type: 'PARSE_TRENDING', html }` | offscreen 文档 | 规范化的仓库列表或白名单 diagnostic |

消息检查发送者扩展 ID，后台入口仅允许 Popup。没有对外消息接口。网络 URL 固定，不接受来自网页或消息的任意抓取 URL。

## 本地存储

`discover.cache.v1`：

```js
{
  version: 1,
  source: 'trending', // 或 'search'
  sourceNote: '',
  // 搜索降级时可含 diagnostic: { stage: 'request', code: 'http', status: 503 }
  fetchedAt: 1700000000000, // 示例：成功取得数据的时间戳
  repos: [{
    fullName: 'owner/repository',
    url: 'https://github.com/owner/repository',
    description: '项目描述',
    language: 'TypeScript',
    languageColor: '#3178c6',
    stars: 12345,
    forks: 123,
    todayStars: 42 // 无数据时为 null，不伪造为 0
  }]
}
```

`discover.attempt.v1` 保存最近尝试时间及错误信息，跨 Service Worker 重启保持节流；`discover.theme` 保存 `light`、`dark` 或 `system`，不存在或无效时跟随系统。

`discover.preferences.v1`：

```js
{
  version: 1,
  languages: ['Python', 'TypeScript'],
  languageWeights: { Python: 5, TypeScript: 2 },
  keywords: ['AI', '前端'],
  excludedLanguages: ['PHP'],
  excludedKeywords: ['blockchain']
}
```

每个列表最多 30 项，每项最多 60 个 UTF-16 码元，忽略大小写去重。语言权重只接受 1–5 整数，无效时为 1，未选语言的权重丢弃。旧安装无需迁移；缺失/未知版本使用空偏好。读取均经过规范化，Options 保存前额外检查超限并提示，避免静默截断。

`discover.onboarding.v1`：

```js
{ version: 1, status: 'completed', interests: ['ai', 'frontend', 'devops'] }
// status 也可为 skipped（主动跳过）、existing（已有偏好或已保存 Options）。
// 后两种状态的 interests 为空；completed 必须有 3–5 个有效领域。
```

只有无引导状态且无有效偏好的用户看到引导。最多 5 个领域 × 4 个关键词，共 20 项，仍在原偏好列表上限以内。完成与跳过都持久化，恢复默认偏好不清除引导状态。Popup 引导与 Options 保存通过同源 Web Locks 的 `discover.preferences` 锁串行化，提交时重新读取存储，避免引导覆盖在另一窗口刚保存的设置。记录旧用户状态失败不阻断已有缓存浏览。

每条不感兴趣记录单独保存，键为 `discover.feedback.v1:` + 小写 `owner/repo`：

```js
{
  version: 1, fullName: 'owner/repository', language: 'Python',
  interests: ['ai'], keywords: ['AI'], hiddenAt: 1700000000000
}
```

仓库名按本地格式校验并限制为 200 字符，语言与关键词沿用 60 字符和 30 项限制，领域必须在固定词表中。读取只接受键与记录一致的有效版本。特征来自标记时的完整描述、名称、语言和已命中的兴趣关键词；领域按固定词表判断，没有网络请求或 topics。领域 ID 与领域关键词需视为持久化协议，未来改动需考虑旧记录。

排序时被标记的仓库按大小写不敏感的名称隐藏；相同语言扣 10 分、相同领域扣 5 分、匹配任一记录关键词扣 5 分，每类只扣一次，最多 20 分。零分和负分均保留，同分仍按来源顺序。恢复只删除所选存储键，移除对应特征；其他反馈/排除仍然生效。Popup 提供本次打开期间最近一次操作的撤销，Options 提供永久可访问的逐条/全部恢复列表。每仓库一键避免不同窗口改不同仓库时互相覆盖；同一仓库并发操作以最后一次存储写入为准。

目前使用 `owner/repo` 作为仓库键，仓库更名后不能追踪原身份；收藏沿用名称标识；未来需要重命名追踪时再考虑官方数值 ID。反馈与偏好、缓存均分开，恢复默认表单不清除反馈，也不更新缓存 TTL。

## 收藏数据流与边界

```text
推荐/趋势卡片 → 显式收藏/取消 → 同仓库 Web Lock
                                 ↓
                   chrome.storage.local 独立收藏键
                                 ↓ storage.onChanged
               各窗口按钮同步 / 收藏 Tab 按收藏时间降序
```

收藏键为 `discover.favorite.v1:` + 小写 `owner/repo`：

```js
{
  version: 1,
  savedAt: 1700000001000, // 实际收藏时间，决定列表顺序
  snapshotAt: 1700000000000, // 来源缓存 fetchedAt，决定卡片数据时间
  repo: { /* normalizeRepo 生成的仓库字段，同缓存仓库结构 */ }
}
```

仓库名称限制 200 字符，摘要限制 2000 个 Unicode 码点，语言限制 60 个码点；UI 描述仍截取 120 个码点。读取校验版本、正整数时间、键/名称一致性；URL 重新构造，未知计数为 null，无效记录忽略。复用单仓库规范化，不使用限制 20 条的 normalizeRepos，收藏数可超出每日榜单数量。

Popup 在后台读取之前先显示本地收藏，收藏渲染不依赖 cache 存在；无缓存、断网、后台消息失败时仍能浏览。收藏不走推荐排序或反馈过滤，不改变原始缓存、TTL、偏好或反馈。切换收藏隐藏趋势刷新按钮，数据来源标明“本地收藏”，卡片标明快照时间，历史日增不会显示为今天。

添加/移除使用仓库收藏键作为 Web Locks 锁名；添加前重新读取该键，重复添加保留首次快照和时间。每次仅写/删该仓库的键，不读改写整个收藏数组；不同仓库互不覆盖，同仓库按锁内操作顺序执行。各窗口收到 storage.onChanged 后同步，按钮在操作期间禁用；失败不乐观修改数据，保留重试入口。取消收藏后键盘焦点回到状态提示，避免移除卡片后丢失焦点。

Trending 没有官方仓库 ID，选择不额外发请求，沿用不区分大小写的名称标识；更名/转移视为新名称，既不猜测合并，也不保证旧名称重用后的身份一致。快照不自动追新，取消后重新收藏当前榜单可更新；不在 GitHub 上执行 Star，没有新增权限或后台消息类型，保持 TRUSTED_CONTEXTS 限制。

## 失效和恢复

- 日榜页面变更、空数据或请求失败：改用官方搜索，保留明确的不同数据口径。
- 两个来源都失败：不覆盖上次成功缓存，返回错误提示并保留原数据时间。
- 冷却：成功后 60 秒；失败后 5 分钟。自动检查实际只在对应来源的 TTL 过期时抓取，日榜 24h、搜索降级 1h；旧缓存仍保留到成功替换。
- 每个请求超时 18 秒；日榜失败后搜索可能再花费 18 秒。
- Service Worker 是可暂停的，小时 alarm 只做机会性检查，不承诺浏览器休眠时准点执行。
- 日榜先校验 HTTP 状态、最终 origin/path/since=daily、Content-Type，再校验 HTML 大小（最多 5,000,000 字符）与 DOM 结果；失败时以白名单阶段/代码形成诊断，搜索成功也保留。
- offscreen 消息最多等待 10 秒，超时/断开/无效回复可降级；解析后关闭，关闭失败不抹掉成功结果。create/getContexts 失败单独标记。
- 原始 HTML 仅在隐藏文档中解析，解析后关闭该文档；不执行远程脚本，不加载远程样式。
- 更新源码后若 Chrome 尚未重载 Manifest，原生设置入口可能失败；Popup 会改用 `chrome.tabs.create` 打开固定内部 Options URL，无需新增权限。两种方式均失败时提示到 `chrome://extensions` 重新加载；无需卸载或清除数据。

## 后续扩展边界

推荐已消费同一份规范化项目缓存。收藏已实现；后续加入刷新模式、可选 Token 和页面关联推荐，这些尚未实现。Token 必须仅后台使用，不可下发给未来的 Content Script；不能直接放开现有 TRUSTED_CONTEXTS 存储边界。当前为收集分散的反馈与收藏键，Popup/Options 会读本地存储再筛选前缀；引入 Token 前需要改为仅枚举并读取获准的键，避免扩展 UI 读取 Token。

## Popup 尺寸约束

工具栏弹窗默认 420 × 600 CSS 像素。`html` 和 `body` 明确设置 420px 宽度，不使用 `max-width: 100vw`，避免 Chrome 根据初始窄视口计算出错误弹窗尺寸。

`fitPopupHeight()` 在初始布局及 resize 时适配实际可用高度，忽略过小的临时视口。顶部和底部不滚动；卡片与可展开提示共用一个滚动区域。修改后必须验证实际工具栏 Popup，不能只在固定视口的普通标签页中预览。

可用高度 ≤400px 时隐藏品牌头部并缩小顶部间距，保留 Tabs、设置入口和底栏，为卡片滚动区域留出空间；不改变根节点尺寸计算。

## 可选外观

`discover.appearance.v1` 保存 `github`（默认）或 `apple`；缺失、无效值回退 GitHub。与 `discover.theme` 的 system/light/dark 正交。Options 预览只改本页，保存时与偏好/主题同次写入，失败保留表单；未保存表单不被其他窗口覆盖。Popup 订阅此键并只更新根节点 `data-appearance`，不重建卡片、不刷新数据。

样式统一在 `shared/apple-appearance.css` 中，以 `data-appearance=apple` 限定；原 GitHub 样式及宽度/高度算法保持。系统字体、不透明内容卡、语义色变量、可见焦点、减少动画/提高对比度适配；风格参考来源和许可见 README。

### Apple 风格设计依据与验证

本产品是供开发者快速浏览开源项目的桌面扩展；采用 Apple 的可读性与分组原则，仍遵循浏览器交互，不仿造 macOS 窗口控件。保持 GitHub 的仓库名、语言点、Star/Fork 和来源排名这一信息结构。标志性变化是紧凑的分段导航与不透明圆角项目卡，减少装饰，突出项目内容。

常规布局：品牌 → 标题/设置 → 三 Tab → 来源/刷新 → 可滚动项目卡 → 数据时间。短屏布局隐藏品牌、收紧间距，保留同样的操作与滚动内容；Options 窄屏将语言表格转为单列。无新增转场动画。

| 语义 | 亮色 | 暗色 | 对卡片背景的对比度（亮/暗） |
| --- | --- | --- | --- |
| 页面 / 卡片 | #f5f5f7 / #ffffff | #18181a / #242426 | — |
| 正文 | #1d1d1f | #f5f5f7 | 16.83 / 14.23 |
| 次级文字 | #626269 | #aeaeb5 | 6.05 / 7.03 |
| 链接 | #0066cc | #80baff | 5.57 / 7.66 |

对比度按 WCAG 相对亮度计算，正文/次级文字/链接在页面背景上也均 ≥4.5:1。数值是本次 Web 配色，不声称是 Apple 系统颜色 API。正文 13px、项目标题 16px、页标题 22px，使用系统字体，不加载远程字体。

读取的技能参考：
- `accessibility.md › Vision / Mobility`：“Strive to meet color contrast minimum standards.” 与桌面 28×28pt 默认控件参考，转为本项目至少 28px 高的主要按钮。
- `layout.md › Visual hierarchy`：“Group related items to clearly express related information or functions.” 应用于项目卡与设置分组。
- `typography.md › Conveying hierarchy`：“Minimize the number of typefaces you use, even in a highly customized interface.” 保留单一系统字体栈。
- `segmented-controls.md › Best practices`：“In general, keep segment size consistent.” 三个导航标签等宽，继续使用原有 ARIA tab 语义与方向键操作。
- `color.md › Best practices`：“Make sure all your app’s colors work well in light, dark, and increased contrast contexts.” 使用语义 CSS 变量、亮暗/提高对比度规则。

技能来源见 README。用户要求亮暗主题切换优先于原生 Apple 应用通常不单独提供主题开关的建议。屏幕阅读器软件与 macOS 真机尚未实测；已检查 ARIA、键盘焦点、175% 缩放、375px 设置页和两种主题的实际截图。
