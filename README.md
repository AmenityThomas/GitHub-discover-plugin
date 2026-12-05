# GitHub分析插件 
## 简介
- 一个**GitHub**网页插件，从**GitHub**上面抓取每日最值得浏览的项目返回用户，同时提供个人定制，为用户提供个性化推荐，化解了**GitHub**没有推荐项目的缺陷❤️

## 动机
- 每次刷视频的时候都看见过由自媒体创作者推荐**GitHub**项目，但除了刷视频和访问**Bonjour！**（打个广告bushi）没有什么途径获取项目，于是就诞生了这个项目（骗你的其实是我编的）😊


---

## GitHub Discover · 第一阶段使用说明

在 Chrome 扩展弹窗中发现 GitHub 开源项目。Manifest V3、原生 JavaScript、纯 CSS，无后端、无运行时依赖、无需构建。

### 第一阶段范围

- 获取 GitHub Trending 日榜，保留源站排名，最多展示 20 个项目。
- 卡片展示 `owner/repo`、最多 120 字符的描述、语言色点、Star、Fork、可用时的今日新增 Star。
- 420px 弹窗、可滚动列表、仓库链接、手动刷新、亮暗主题。
- 本地缓存 24 小时，缓存过期后自动刷新；断网或请求失败时继续展示上次成功数据。
- 明确展示数据时间、数据来源、旧缓存状态、请求失败及降级提示。

本阶段**未实现**个性化排序、兴趣引导、收藏、Options/Token 设置和 GitHub 页面注入，不会出现这些功能的占位按钮。默认主题跟随系统，手动切换后保存到本地。

### 本地加载

需要 Chrome 116 或更高版本。

1. 下载或克隆本项目，保留目录结构。
2. 打开 `chrome://extensions`，启用右上角“开发者模式”。
3. 点击“加载已解压的扩展程序”，选择**包含 `manifest.json` 的项目根目录**。
4. 在 Chrome 工具栏的扩展菜单中固定 **GitHub Discover**。
5. 点击扩展图标。首次安装会尝试获取数据，首次打开时也会检查缓存。

加载扩展不需要 Node.js，不要直接双击 `popup.html`；浏览器普通页面没有扩展 API。

代码修改后，在 `chrome://extensions` 点击扩展的重新加载按钮，再重新打开弹窗。

#### 命令行加载

支持该参数的 Chromium / Chrome for Testing 可直接加载项目，例如在 PowerShell 中：

```powershell
& 'C:\path\to\chrome.exe' --user-data-dir="$PWD\.chrome-dev-profile" --load-extension="$PWD"
```

将可执行文件路径替换为自己的浏览器路径，在项目根目录运行。请使用单独的测试配置目录，避免浏览器复用已打开的窗口而忽略参数。

**新版 Google Chrome 正式版可能禁用 `--load-extension` 参数**。这属于浏览器限制，请使用上面的“加载已解压的扩展程序”流程，或使用 Chromium / Chrome for Testing。

### 数据口径与限制

#### 日榜：首选数据源

从 `https://github.com/trending?since=daily` 读取页面，通过浏览器 DOM 解析器提取项目。正常情况下，一次刷新只需要一次页面请求，不需要逐仓库调用 REST API。

- GitHub Trending 是 GitHub 的日榜算法排序，**不是对全站仓库精确计算的 24 小时 Star 增速榜**。
- “今日”新增 Star 使用源站显示的数字，不自行推算。字段缺失时不显示。
- 源站不足 20 个项目时展示实际数量，不重复补齐。
- Trending 没有官方稳定的 JSON 接口；GitHub 改版可能导致解析失效。

#### 降级：官方 API 近期热门项目

日榜请求或解析失败时，调用：

```text
GET https://api.github.com/search/repositories
    ?q=created:>=YYYY-MM-DD stars:>0 archived:false fork:false
    &sort=stars&order=desc&per_page=20
```

日期取请求时 UTC 日期减去 7 天。结果为近 7 天新建项目的**累计 Star 排名**，不等于今日增长；界面会显示“近期热门项目”和降级提示，不显示今日新增 Star。

本阶段使用公开未鉴权 API，一般 REST 限额为每 IP 每小时 60 次，搜索还有单独的更严格限额；实际以 GitHub 响应为准。遇到限流时保留缓存并提示稍后重试。

#### 缓存和刷新

- 最近一次成功数据保存在 `chrome.storage.local`，默认有效期为 24 小时。
- 打开弹窗先展示缓存；缓存过期后刷新。安装、浏览器启动和每小时检查也会在需要时刷新。
- 浏览器关闭、睡眠或后台暂停期间不保证准点刷新；下次打开后会重新检查。
- 手动刷新可提前更新有效缓存，但成功请求后至少间隔 60 秒；请求失败后等待 5 分钟再试，按钮会显示倒计时。
- 同时触发的刷新合并为一次任务。断网时即使缓存已经过期，也保留旧结果并标明状态。
- 首次使用且没有网络时显示错误与重试入口，不展示虚构项目。

### 权限与隐私

| 权限 | 用途 |
| --- | --- |
| `storage` | 保存项目缓存、刷新状态和主题 |
| `alarms` | 定时检查缓存是否过期 |
| `offscreen` | 在隐藏的扩展文档中解析日榜 HTML；Service Worker 没有 DOMParser |
| `https://github.com/*` | 请求 GitHub Trending |
| `https://api.github.com/*` | 日榜失败时使用官方搜索 API |

所有请求仅发送到 GitHub，使用 `credentials: omit`，不携带浏览器登录 Cookie。没有分析服务、广告、遥测、自建服务器或远程脚本。只保存本地数据；卸载扩展后由 Chrome 清除。原始远程 HTML 不插入可见界面，卡片文本通过 `textContent` 渲染。

### 项目结构

```text
manifest.json                 扩展声明和权限
background/service-worker.js  生命周期、消息入口、后台任务
background/github.js          日榜请求、官方 API 降级
background/cache.js           缓存、并发合并、失败保留与节流
background/offscreen.*        DOM 解析运行环境
shared/model.js               数据规范化、数字格式、语言颜色和 TTL
shared/trending-parser.js     日榜结构化提取
popup/popup.*                 基础界面与交互
assets/icon-*.png             扩展图标
tests/*.test.js               数据与缓存行为测试
scripts/check.mjs             扩展文件、图标和语法检查
ARCHITECTURE.md               模块职责与数据流
```

### 开发检查

可选安装 Node.js 20+。不需要安装 npm 包：

```powershell
npm test
npm run check
```

测试覆盖 API 降级、失败保留缓存、并发刷新合并、TTL 边界、节流、数据规范化和描述截断。真实浏览器还应检查：

1. 全新加载扩展，显示真实项目与来源，点击仓库能打开正确页面。
2. 切换主题、关闭并重新打开弹窗，主题与缓存均保留。
3. 等待刷新冷却结束后手动刷新，按钮和数据时间更新。
4. 有缓存时断网，刷新失败后原卡片仍显示；没有缓存时断网，显示错误。
5. 检查长仓库名、缺失描述/语言及列表底部，无横向溢出。

### 图标许可

界面包含 GitHub Octicons 图标及适配路径，遵循 MIT 许可，见 `assets/OCTICONS-LICENSE.txt`。扩展的罗盘标识为本项目绘制，不代表 GitHub 官方出品。

### 项目许可证

本项目采用 [MIT License](LICENSE.md)，版权所有 © 2026 AmenityThomas。允许使用、修改和分发，包括商业用途；分发时须保留版权声明和许可证。第三方图标的许可声明保留在 `assets/OCTICONS-LICENSE.txt` 中。

### 后续开发交接

Part 1 已完成。继续开发前请阅读 [精简交接摘要](HANDOFF.md)，其中记录当前范围、关键约束、验证方式及下一阶段建议。
