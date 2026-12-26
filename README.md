# Kumo Rules

Kumo 的站点规则仓库。**一条规则就是一个资源站点**：在 Kumo 里安装规则，相当于接入该规则对应的站点；停用或删除规则，也就是停用或删除这个站点。Kumo 不内置资源站点。

仓库当前包含 **25 条规则**：11 个 MacCMS 采集站和 14 个带独立站点的动漫/综合资源站。所有规则都按 Kumo 自己的 `kumo-rule@1` 格式编写，由 Kumo 的规则引擎执行。

## 在 Kumo 中使用

1. 打开 Kumo 左侧「规则库」。
2. 使用默认规则仓库地址 `https://github.com/ddothh/kumo-rules`（或本仓库的原始地址），点击「保存并同步」。地址对应当前可访问的 `main` 分支；新增或修改的规则需要先推送到远端。
3. 在「发现规则」里按类别筛选或搜索站点，点击「安装规则」即可接入。规则安装后立即启用；也可通过「导入规则」选择或粘贴 Kumo 规则 JSON。
4. 在「已安装规则」里可以测试、启停或删除规则。启用的规则参与作品匹配，并出现在作品详情的「选择片源」里。

仓库地址解析约定：`https://github.com/<owner>/<repo>` 会从 `main` 分支读取根目录的 `kumo-rules.json`；也可以直接填写静态 JSON 清单地址。规则文件只能来自仓库同源目录。

规则只描述站点公开页面的访问方式，不代表站点内容被 Kumo 托管、背书或保证长期可用。请仅访问你有权访问的内容，并遵守当地法律和站点条款。

## 目录结构

```text
kumo-rules.json         规则清单（kumo-rule-index@1）
rules/<id>.json         每条规则一个文件，文件名与 rule.id 一致
scripts/validate.mjs    无依赖的结构校验脚本
```

清单给出所有规则的 `id`、名称、版本、分类、简介、主页和文件路径。客户端先读清单，再按需下载单条规则，所以不会为了安装一个站点而下载全部规则。

## 规则设计

统一元数据：

| 字段 | 说明 |
| --- | --- |
| `format` | 固定为 `kumo-rule@1` |
| `id` | 小写字母、数字、连字符；同时是安装后的站点 ID |
| `name` / `version` / `category` | 站点名、规则版本、`movie`/`tv`/`anime`/`mixed` |
| `description` / `homepage` | 规则说明与站点主页 |
| `engine` | `maccms`、`html` 或 `json` |
| `headers` | 可选请求头（例如站点要求的 Referer） |
| `access` | `http`（默认）或 `browser` |
| `playback.mode` | 可选，`extract`（默认）、`direct` 或 `browser` |

### 1. `maccms`：标准采集接口

用于已有标准 MacCMS JSON 接口的站点，原样保存 `api` 地址。Kumo 用同一套解析器处理搜索、详情、线路和剧集。

### 2. `html`：公开 HTML 页面

`search` 和 `detail` 各由请求、XPath 选择器组成：

```json
{
  "format": "kumo-rule@1",
  "id": "example-html",
  "name": "示例站",
  "version": "1.0.0",
  "category": "anime",
  "description": "示例规则",
  "homepage": "https://example.com/",
  "engine": "html",
  "search": {
    "request": { "url": "https://example.com/search", "query": { "wd": "{q}" } },
    "list": "//div[contains(@class,'result-card')]",
    "item": { "title": ".//h3/a", "url": ".//h3/a" },
    "meta": { "poster": ".//img/@data-src", "remarks": ".//span[@class='note']" }
  },
  "detail": {
    "fields": { "title": "//h1", "description": "//meta[@name='description']/@content" },
    "groups": {
      "list": "//div[contains(@class,'play-list')]",
      "episodes": ".//a", "title": ".", "url": "."
    }
  }
}
```

- `search.list` 是全局 XPath，每个节点是一张结果卡；`item.title`、`item.url`、`meta.*` 是相对卡片的 XPath。
- `detail.request` 省略时请求搜索结果里的链接，可用 `{id}` 引用它；`detail.groups.*` 是相对线路容器的 XPath（以 `.//` 开头）。
- 剧集节点的 `title`、`url` 通常都是 `.`。若链接需要再包装一层，用 `detail.episodeUrl` 模板，如 `https://example.com/play/{id}/{episodeNumber}`。
- 详情页未显式给出的标题、海报和简介会依次尝试 `h1` / `og:title` / `title`、`og:image` 和 description meta。

### 3. `json`：公开 JSON 接口或混合站点

`search` 使用一个小而明确的 JSONPath 子集：`$`、点号键、`[n]`、`[*]`、`['key']`；不支持过滤表达式或函数。

```json
{
  "engine": "json",
  "search": {
    "request": { "url": "https://example.com/api/search", "query": { "wd": "{q}" } },
    "list": "$.data.list[*]",
    "item": { "title": "$.name", "id": "$.id", "poster": "$.pic", "remarks": "$.note" }
  },
  "detail": {
    "request": { "url": "https://example.com/api/detail", "query": { "id": "{id}" } },
    "fields": { "title": "$.data.name", "description": "$.data.content" },
    "groups": { "mode": "delimited", "names": "$.data.from", "entries": "$.data.urls" }
  }
}
```

`detail.groups` 支持三种写法：

- `delimited`：`names` 指向以 `$$$` 分隔的线路名，`entries` 指向以 `#` 分隔、每项为 `剧集名$URL` 的剧集串；可用 `separators` 覆盖 `groups`、`entries`、`fields` 三个分隔符。
- `collection`：把数组逐项映射为剧集，`list`、`title`、`url` 都是 JSONPath。适合“一集一个对象”的接口。
- 混合站点：搜索是 JSON，但详情是 HTML 时，设置 `detail.format: "html"`，`detail.groups` 就使用与 `html` 规则相同的 XPath 结构。

请求可用 `{q}`（搜索词）、`{keyword}`（同义）、`{page}`、`{id}` 占位符，可出现在 URL、查询参数、请求头或 JSON 请求体。查询参数由客户端编码；写在 URL 路径中的 `{q}` 也会由 URL 解析器按路径规则编码。`POST` 的对象 body 会序列化为 JSON。

## 播放能力：明确区分“能发现”与“能播放”

- `extract`（默认）：把剧集 URL 当作播放页，读取页面、`iframe` 和常见 `player_aaaa` 数据，查找公开的 HLS/MP4 地址；最多跟进两层同源/嵌入页面。
- `direct`：剧集地址本身必须是可播放直链（`.m3u8`/`.mp4`/`.m4v`/`.webm`/`.mov`），否则直接报错，不抓取页面。
- `browser`：规则元数据可以正常展示，但播放器需要真实浏览器会话（例如前端渲染的播放页或 Cloudflare 校验）。Kumo 桌面端**不会假装能播放**，会给出明确提示；它也不会尝试绕过登录或人机校验。

`access: "browser"` 表示该站点的搜索/详情也需要浏览器验证，此时规则作为站点目录保留，但 Kumo 的公开 HTTP 引擎会直接说明限制，不向站点发送绕过请求。

## 当前规则

共 25 条，清单以 `kumo-rules.json` 为准：

- **11 个 MacCMS 采集站**：暴风资源 `bfzy`、如意资源 `ryzy`、奇异资源 `qyzy`、天堂资源 `ttzy`、非凡资源 `ffzy`、ikun资源 `ikun`、量子资源 `lzzy`、淘片资源 `tpzy`、光速资源 `gszy`、红牛资源 `hnzy`、西瓜资源 `xgzy`。
- **14 个独立站点规则（由 KazumiRules 活跃条目调研后按 Kumo 格式重写）**：七色番 `7sefun`、AGE动漫 `age`、动漫巴士 `dm84`、Fantuan `fantuan`、路漫漫 `lmm`、次元方舟 `cyfz`、dalvdm `dalvdm`、GiriGiriLove `girigirilove`、量子资源网 `lzizy`、MiFun `mifun`、月之祠 `moonci`、MuteFun动漫 `mutefun`、星之海动漫 `xzh`、扎口动漫 `zakoway`。

第三方站点随时可能改版、撤下内容或开启访问校验。规则的版本号表示 Kumo 规则文件的修订，不代表上游站点的接口承诺。需要浏览器验证的站点（目前是 `fantuan`、`lmm`、`dalvdm`、`mutefun`）会保留可审阅的规则与状态说明，但不会出现在可用的 HTTP 搜索结果里。

## 校验

只需要 Node.js 18+，无第三方依赖：

```powershell
npm run validate
```

校验内容包括：清单格式、id 唯一性、文件路径不能逃出仓库、规则格式与引擎、请求地址、搜索/详情字段、线路分组与 `browser` 权限标注。它不联网，也不证明站点当前可用；联网兼容性由 Kumo 的规则测试覆盖。

## 贡献规则

1. 在 `rules/` 新建 `<id>.json`，并在 `kumo-rules.json` 的 `rules` 数组登记。
2. 只使用公开、无需登录的页面或接口，不写 Cookie，不伪造登录态，不绕过验证码。
3. 优先写小而稳定的选择器；站点需要浏览器执行时如实标注 `playback.mode: "browser"`，不要用 `extract` 假装可播。
4. 更新 `version` / 清单 `version` 和 `updatedAt`，运行 `npm run validate`。
5. 若站点失效，请修复选择器或将该规则标记为浏览器限制；不要移除来源说明后改写成其他站点。

本仓库只包含 Kumo 自有的规则数据和校验工具，不包含第三方播放器代码或文案。
