# GitHub Discover 第一阶段架构

## 运行方式

原生 ES Modules，无需打包。Chrome 根据 `manifest.json` 加载 Service Worker，点击扩展图标时打开 Popup。没有 Content Script，没有后端，也不会修改 GitHub 页面。

## 模块职责

| 模块 | 职责 |
| --- | --- |
| `background/service-worker.js` | 安装/启动、定时检查、消息分发，创建并关闭 offscreen 文档 |
| `background/github.js` | GitHub 请求、超时、HTTP 错误处理、日榜到官方搜索的降级 |
| `background/cache.js` | 24 小时 TTL、并发合并、刷新冷却、失败保留缓存 |
| `background/offscreen.html/js` | 为 Service Worker 提供 DOMParser 环境，仅返回提取后的 JSON |
| `shared/trending-parser.js` | 按 `article.Box-row` 提取链接、描述、语言与各类计数 |
| `shared/model.js` | 规范化仓库、限制条数、安全链接、计数格式与缓存校验 |
| `popup/popup.html/css/js` | 缓存优先展示、刷新、错误/降级状态、列表与主题 |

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

## 消息约定

| 消息 | 接收者 | 返回 |
| --- | --- | --- |
| `{ target: 'background', type: 'GET_STATE' }` | Service Worker | 缓存、过期状态、错误、冷却时间、是否刷新中 |
| `{ target: 'background', type: 'REFRESH', force }` | Service Worker | 刷新完成或冷却中的相同状态；`force` 跳过 TTL，但不绕过节流 |
| `{ target: 'offscreen', type: 'PARSE_TRENDING', html }` | offscreen 文档 | 规范化的仓库列表或解析错误 |

消息检查发送者扩展 ID，后台入口仅允许 Popup。没有对外消息接口。网络 URL 固定，不接受来自网页或消息的任意抓取 URL。

## 本地存储

`discover.cache.v1`：

```js
{
  version: 1,
  source: 'trending', // 或 'search'
  sourceNote: '',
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

`discover.attempt.v1` 保存最近尝试时间及错误信息，跨 Service Worker 重启保持节流；`discover.theme` 保存用户显式选择的 `light` 或 `dark`。

仓库键目前使用 `owner/repo`，足够用于单个趋势快照。本阶段没有收藏或永久仓库标识需求；未来实现收藏与仓库重命名追踪时再引入官方数值 ID。

## 失效和恢复

- 日榜页面变更、空数据或请求失败：改用官方搜索，保留明确的不同数据口径。
- 两个来源都失败：不覆盖上次成功缓存，返回错误提示并保留原数据时间。
- 冷却：成功后 60 秒；失败后 5 分钟。自动检查实际只在 TTL 过期时抓取。
- 每个请求超时 18 秒；日榜失败后搜索可能再花费 18 秒。
- Service Worker 是可暂停的，小时 alarm 只做机会性检查，不承诺浏览器休眠时准点执行。
- 原始 HTML 仅在隐藏文档中解析，解析后关闭该文档；不执行远程脚本，不加载远程样式。

## 后续扩展边界

未来的个性化排序可消费同一份规范化项目缓存，避免不同 UI 重复联网。收藏、Token/Options 和页面关联推荐属于后续阶段，当前没有实现、占位交互或额外权限。

## Popup 尺寸约束

工具栏弹窗默认 420 × 600 CSS 像素。`html` 和 `body` 明确设置 420px 宽度，不使用 `max-width: 100vw`，避免 Chrome 根据初始窄视口计算出错误弹窗尺寸。

`fitPopupHeight()` 在初始布局及 resize 时适配实际可用高度，忽略过小的临时视口。顶部和底部不滚动；卡片与可展开提示共用一个滚动区域。修改后必须验证实际工具栏 Popup，不能只在固定视口的普通标签页中预览。
