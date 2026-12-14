# Nota — Chrome 新标签页 Markdown 编辑器

日期：2026-12-14
状态：待批准
工作名：Nota（可随时改）

## 1. 意图与原因

当前新标签页使用 BriskNote，它是富文本笔记，不是 Markdown。MemoPad New Tab 功能接近，但界面粗糙。目标是做一个接管新标签页、交互参照 MarkText 的 Markdown 编辑器：打开新标签即写，即时渲染，可切源码，左侧文档列表，大纲，专注/打字机模式。数据完全留在本机，不读本地 `.md` 文件。

## 2. 目标、非目标、反目标

### 目标

- Chrome MV3 扩展，`chrome_url_overrides.newtab` 接管新标签页。
- 多笔记，左侧列表，新建、删除、搜索。
- 编辑器默认 IR（即时渲染，类似 Typora/MarkText），可切单栏源码模式。
- KaTeX 数学公式、Mermaid 图表、代码高亮、表格、任务列表。
- 粘贴/拖入图片，内嵌为 data URL。
- 大纲面板，点击跳转。
- 专注模式、打字机模式。
- 导入、导出 `.md`。
- 浅色/深色主题，默认跟随系统。
- 全本地、无账号、无网络请求。

### 非目标（首版不做）

- 读取本地文件或文件夹（File System Access API）。
- 云同步、账号、协作。
- 多标签页同时打开多篇笔记。
- 文件夹树、重命名文件、笔记收藏/置顶。
- PDF、HTML、Word 导出。
- 原始 HTML 渲染。
- 自定义主题、插件系统、国际化。
- 移动端或非 Chrome 浏览器。
- MarkText 全量功能复刻。

### 反目标（技术上做到了也算失败）

- 任何数据离开本机。
- 任何运行时远程资源（CDN、字体、遥测）。
- 为“以后可能要”引入抽象层或配置项。
- 视觉上像通用后台管理界面。

## 3. 约束

- Manifest V3，扩展页运行，无 content script，无 background service worker，无 host permission。
- 权限仅 `storage`、`unlimitedStorage`。
- MV3 CSP 禁止远程脚本。Vditor 的 `cdn` 必须指向扩展内打包资源：`chrome.runtime.getURL('vditor')`。
- 笔记存 `chrome.storage.local`。图片以 data URL 内嵌在 Markdown 正文中，依赖 `unlimitedStorage` 解除 10 MB 配额。
- 构建产物是 `dist/`，以“加载已解压的扩展程序”方式安装，不发布商店。
- 界面语言：简体中文。文案集中在一个模块，便于以后加英文。

## 4. 方案比较

### A. Vditor + Vite + 原生 TypeScript（已选）

Vditor 的 IR 模式最接近 MarkText 的即时渲染，自带工具栏、代码高亮、KaTeX、Mermaid、撤销栈。无框架，构建简单。

代价：Vditor 资源需本地化；默认样式要覆盖；Vditor 没有单栏纯源码模式，需要额外做 CodeMirror 源码面板；内部 DOM 结构要实测。

### B. Milkdown + Vite

ProseMirror 内核，外观和控制力最好，但工具栏、大纲、源码模式、数学、Mermaid 全部要自己拼插件，工作量约为 A 的 2–3 倍。

### C. Toast UI Editor

自带所见即所得和分栏，但包体积大、视觉风格强，改造成本高，且对 Markdown 之外的功能绑定较多。

选择 A。源码模式用 CodeMirror 6 单独实现，避免依赖 Vditor 的分栏模式。

## 5. 产品形态

### 5.1 布局

```
┌────────────────┬──────────────────────────────────────────┐
│ Nota       ＋  │  ☰   [即时|源码]       大纲  视图  导出   │
│ ┌────────────┐ │──────────────────────────────────────────│
│ │ 搜索       │ │  [Vditor 工具栏，窄、无边框]              │
│ └────────────┘ │                                          │
│ 笔记 A         │            # 标题                        │
│ 笔记 B         │            正文……                        │
│ 笔记 C         │                                          │
│                │                                          │
│                │  128 字 · 已保存                          │
│ ⚙              │                                          │
└────────────────┴──────────────────────────────────────────┘
                    右侧大纲（可折叠，200px）
```

- 侧栏宽 240px，可折叠，状态持久化。
- 侧栏底部放设置入口（主题、快捷键说明）。
- 编辑器内容列最大宽度 720px，居中。
- 大纲在右侧独立栏，不用 Vditor 内置悬浮大纲。
- 状态栏常驻编辑器底部：字数、保存状态。

### 5.2 侧栏

- 顶部：产品名、新建按钮。
- 搜索框：输入后 150 ms 防抖，匹配标题和正文纯文本；匹配处不要求高亮。
- 笔记项：标题一行省略，下方显示相对时间。当前笔记有浅色底和左侧强调条。
- 排序：`updatedAt` 倒序。不做手动排序。
- 删除：笔记项悬停显示更多按钮，或右键；弹自定义 `<dialog>` 确认。
- 空状态：无笔记时显示“新建第一篇笔记”；搜索无结果时显示“没有匹配的笔记”。

### 5.3 顶栏

左侧：侧栏折叠按钮。中间偏右：

- 模式分段控件：`即时` / `源码`。
- 大纲按钮（打开后高亮）。
- “视图”菜单：专注模式、打字机模式、主题（跟随系统/浅色/深色）。
- 导出按钮：导出当前笔记为 `.md`。
- “更多”菜单（`⋯`）：导入 `.md`、删除当前笔记、快捷键说明。

删除笔记的主入口在侧栏笔记项，“更多”菜单里保留一个当前笔记的删除入口。源码模式下专注模式、打字机模式置灰，大纲仍可用。

导入只从“更多”菜单触发，不做拖放 `.md` 导入；拖入非图片文件忽略。

### 5.4 首屏行为

- 有笔记：打开最近更新的笔记，焦点放入编辑器末尾。
- 无笔记：创建一篇空白笔记并聚焦。
- 新标签页打开要快；先渲染骨架，再挂载编辑器。

### 5.5 快捷键

- `Cmd/Ctrl+Alt+N`：新建笔记。不用 `Cmd/Ctrl+N`，浏览器保留给新建窗口，页面无法拦截。
- `Cmd/Ctrl+Shift+F`：聚焦搜索。不用 `Cmd/Ctrl+K`，避免与编辑器的插入链接快捷键冲突。
- `Cmd/Ctrl+E`：导出当前笔记。
- `Cmd/Ctrl+S`：阻止浏览器保存页面，显示“已自动保存”。
- `Cmd/Ctrl+B/I` 等格式快捷键由 Vditor 处理。
- 快捷键在 R1 spike 里逐条实测，被浏览器占用的直接删掉，不留无效绑定。

## 6. 编辑器行为

### 6.1 即时渲染模式

- Vditor `mode: 'ir'`，`cdn: chrome.runtime.getURL('vditor')`，全部资源本地。
- 隐藏 Vditor 的编辑模式切换按钮；模式由应用顶栏控制。
- 工具栏精简为：标题、粗体、斜体、删除线、列表、有序列表、任务列表、引用、代码块、行内代码、链接、表格、图片、撤销、重做。
- 编辑器内字体、行高、标题字号由应用 CSS 覆盖，接近 MarkText：正文 16px / 1.75，标题层级明显，段落间距充足。
- 链接默认新窗口打开，`rel="noopener noreferrer"`。
- 原始 HTML 不渲染；开启 Vditor/Lute 的 sanitize。正文只用 Markdown。

### 6.2 源码模式

- Vditor 存在 IR/SV/WYSIWYG 三种模式，没有单栏纯源码。为避免引入分栏，源码模式用 CodeMirror 6 独立实现。
- CodeMirror 配置：Markdown 语言、行号关闭、自动换行、当前行高亮、主题随应用浅/深色切换。
- 切换方式：切换前先把当前内容刷入存储；进入源码模式用 `vditor.getValue()` 填充 CodeMirror；退出时用 CodeMirror 文档调用 `vditor.setValue()`。
- 两种编辑器不并发存在，切换时销毁/隐藏其中一个，避免双份事件与撤销栈冲突。
- 源码模式不提供实时预览；这是刻意取舍。
- 源码模式下专注模式、打字机模式禁用（按钮置灰）。专注模式依赖 IR 的块结构，不为源码模式再做一套行级实现。
- 大纲在源码模式下仍可用：标题提取时记录行号，点击时用 CodeMirror 把对应行滚到视口并放置光标；即时渲染模式下按标题 DOM 索引跳转。

### 6.3 数学与图表

- KaTeX 行内 `$...$`、块级 `$$...$$`。
- Mermaid 代码块渲染为图。
- 渲染错误只在对应块内显示错误信息，不阻塞编辑器。
- 两者资源均本地打包。

### 6.4 图片

- 粘贴或拖入图片：png/jpeg/gif/webp，单张 ≤ 2 MB。
- 通过 Vditor `upload.handler` 读取为 data URL 并插入 `![文件名](data:image/...)`。
- 超限时拒绝并提示，不静默压缩。
- 不做图床、不上传、不转存 IndexedDB。
- 已知代价：图片会显著增大笔记体积，并拖慢自动保存；2 MB 上限是首版防线。

### 6.5 大纲

- 自行从 Markdown 提取标题，忽略 fenced code block 内的 `#`。
- 层级按 `#` 数量缩进，点击滚动到对应标题元素。
- 输入后 300 ms 防抖重建。
- 空文档不显示大纲栏。

### 6.6 专注模式

- 开启后，光标所在顶层块保持 100% 不透明，其余块降到 30%，120 ms 过渡。
- 监听 `selectionchange`，仅在选区位于编辑器内时更新。
- 关闭后移除所有附加 class。

### 6.7 打字机模式

- 仅即时渲染模式可用；源码模式自动禁用。
- 输入时把光标所在块滚动到编辑区垂直约 40% 位置。
- 用 `requestAnimationFrame` 合并多次滚动；`prefers-reduced-motion` 下用即时滚动。
- 鼠标点击不触发滚动，只有键盘输入触发。

## 7. 数据与存储

### 7.1 Schema

```
nota:v1:meta -> {
  schemaVersion: 1,
  noteIndex: Array<{ id, title, updatedAt, searchText }>,
  settings: {
    theme: 'system' | 'light' | 'dark',
    focusMode: boolean,
    typewriterMode: boolean,
    sidebarCollapsed: boolean,
    outlineOpen: boolean,
    mode: 'ir' | 'source'
  }
}

nota:v1:note:<id> -> {
  id: string,
  content: string,
  createdAt: number,
  updatedAt: number,
  rev: number
}
```

- `noteIndex` 是唯一索引结构，不再另存顺序数组；侧栏每次渲染按 `updatedAt` 倒序排序。
- `title` 从正文推导：首个 `# ` 一级标题；否则首个非空行去掉 Markdown 标记；否则“未命名”。
- `searchText` 为去掉代码块、图片 data URL、Markdown 标记后的纯文本，截断 2000 字。用于搜索，避免每次搜索读取全部正文。
- `rev` 每次成功保存加 1，用于多标签页冲突检测。
- 写入顺序：先写 meta，再写笔记记录。meta 失败则整次保存立即失败，不碰正文。正文写失败时索引可能短暂领先于正文，下次保存会以旧 `rev` 重试，不产生假冲突。
- 索引修复：启动时若 meta 缺失或索引损坏，用 `chrome.storage.local.get(null)` 扫描 `nota:v1:note:*` 重建索引；只在异常路径执行，正常启动不扫描全部笔记。
- 单条笔记记录写入成功但 meta 写失败时，内存索引仍正确；下次保存重试 meta。若用户立即刷新，靠索引修复找回孤立笔记。

### 7.2 自动保存

- 编辑输入后 800 ms 防抖保存。
- 切换笔记、页面隐藏（`visibilitychange`）、窗口失焦前先 flush。
- 保存状态显示：`保存中…` / `已保存` / `保存失败`。
- 保存失败时保留 dirty 状态，显示常驻错误提示，下次输入重试；不丢内存中的内容。
- 最后写入时间更新 `updatedAt`，侧栏顺序随之调整；当前笔记不因排序跳动而失去焦点。

### 7.3 导入

- 接受多个 `.md` / `.markdown` / `text/plain` 文件。
- 每篇创建一条笔记，标题优先取首个 H1，否则用文件名去掉扩展名。
- 导入后选中第一篇；导入失败逐文件提示。

### 7.4 导出

- 导出当前笔记，文件名用标题 slug，回退 `note-<id前6位>.md`。
- 内容为 Vditor `getValue()` 的原始 Markdown；data URL 图片保持内嵌。
- 不做“导出全部”。

### 7.5 删除

- 自定义确认对话框，明确显示笔记标题。
- 删除后选中下一项；没有剩余笔记则立即新建空白笔记。
- 删除不进入回收站。

### 7.6 多标签页并发

每个新标签页都是独立 Nota 实例。默认打开同一篇最近更新的笔记，因此必须防止静默覆盖。

- 内存中记录当前笔记的基准 `rev`。
- 保存前先读存储中的 `rev`：相等才写入并加 1；不等则停止自动保存，显示冲突横幅。
- 冲突横幅两个动作：`载入其他标签页的版本`（丢弃本页未保存内容，需二次确认）、`保留本页`（以当前内容重新写入，`rev` 加 1）。
- 订阅 `chrome.storage.onChanged`：当前笔记被其他标签页更新时，本页无未保存修改则自动载入；有未保存修改则不覆盖，只显示横幅。
- 冲突期间状态栏显示 `有未保存冲突`，不显示“已保存”。
- 不做单实例锁。新标签页被锁死成“已打开”提示不现实，也会破坏“打开即写”。
- 两标签页同时首次写入同一篇仍有极小竞态窗口；`rev` 检测覆盖绝大多数情况，接受该残余风险。

## 8. 视觉规范

### 8.1 色板

浅色：

- 页面 `#ffffff`，侧栏 `#f7f7f5`，正文 `#1f2328`，次要文字 `#6b7280`
- 分隔线 `#e8e8e6`，悬停 `#efefed`，当前项 `#e9e9e6`
- 强调色 `#2f6fed`

深色：

- 页面 `#1e1e1e`，侧栏 `#252526`，正文 `#d4d4d4`，次要文字 `#8b8b8b`
- 分隔线 `#333333`，悬停 `#2d2d2e`，当前项 `#37373a`
- 强调色 `#5b9dff`

### 8.2 字体

- UI：`-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`
- 正文同上，不使用网络字体。
- 代码与源码模式：`ui-monospace, "SF Mono", Menlo, Consolas, monospace`

### 8.3 其他

- 圆角 6px，按钮悬停用背景变化，不用阴影堆叠。
- 动效 120 ms，`prefers-reduced-motion` 下关闭。
- 图标用内联 SVG，线性图标，1.5px 描边。
- 键盘焦点始终可见，按钮有 `aria-label`，分段控件用 `aria-pressed`，对话框用原生 `<dialog>`。
- 对比度不低于 WCAG AA。

## 9. 架构

### 9.1 技术栈

- Vite + TypeScript，原生 DOM，无 UI 框架。
- Vditor（固定版本）。
- CodeMirror 6：`@codemirror/state`、`@codemirror/view`、`@codemirror/lang-markdown`、`@codemirror/language`、主题包。
- 单元测试：Vitest。

### 9.2 文件结构

```
nota/
  public/manifest.json
  newtab.html
  vite.config.ts
  package.json
  scripts/copy-vditor.mjs
  public/icons/
  src/
    main.ts          应用装配、路由式状态（当前笔记、模式）
    storage.ts       chrome.storage.local 封装、schema、迁移
    sidebar.ts       列表、搜索、新建、删除
    editor.ts        Vditor 生命周期、取值/设值、模式切换
    source-editor.ts CodeMirror 6 源码面板
    outline.ts       标题提取与跳转
    focus.ts         专注/打字机
    theme.ts         主题解析与应用
    title.ts         标题、slug、纯文本提取
    i18n.ts          中文文案
    styles/
      app.css
      editor.css
  tests/
    title.test.ts
    storage.test.ts
    outline.test.ts
```

### 9.3 构建

- `scripts/copy-vditor.mjs` 在 build 前把 `node_modules/vditor/dist/*` 复制到 `dist/vditor/`（或 `public/vditor/`，再由 Vite 拷贝）。
- `npm run build` 产出可直接加载的 `dist/`，包含 `manifest.json`、`newtab.html`、JS/CSS、`vditor/` 静态资源。
- `npm run dev` 用 `vite build --watch`，用户手动在 `chrome://extensions` 刷新扩展。不做 HMR。
- Vditor 资源路径必须在打包后验证，不能用相对路径猜。

### 9.4 manifest 要点

```json
{
  "manifest_version": 3,
  "name": "Nota",
  "version": "0.1.0",
  "chrome_url_overrides": { "newtab": "newtab.html" },
  "permissions": ["storage", "unlimitedStorage"],
  "icons": { "16": "icons/16.png", "32": "icons/32.png", "48": "icons/48.png", "128": "icons/128.png" }
}
```

无 host permissions，无 content scripts，无 background。

## 10. 隐私与安全

- 不发起任何网络请求；验收时用 DevTools Network 检查。
- 不收集任何数据，无遥测、无账号。
- Markdown 渲染启用 sanitize，不执行原始 HTML 或脚本。
- 外部链接新窗口打开并加 `noopener noreferrer`。
- 数据只存在 `chrome.storage.local`，卸载扩展即删除。

## 11. 错误处理

- 存储写入失败：保留内存内容，状态栏显示“保存失败”，常驻提示，下次输入重试。
- 图片超限：提示“图片超过 2 MB，未插入”。
- 导入文件读取失败：指出文件名，其他文件继续。
- Mermaid/KaTeX 渲染失败：块内错误提示，编辑器继续可用。
- Vditor 资源加载失败：显示明确错误页，不留白屏。
- 存储 schema 版本不匹配：首版仅支持 v1，读取到未知版本时显示阻断错误页，禁止写入和自动迁移，避免覆盖数据。

## 12. 测试与验收

### 12.1 自动化

Vitest 覆盖纯逻辑：

- 标题推导：H1、无 H1、仅空行、纯符号。
- 文件名 slug：中文、空格、特殊字符、空标题。
- 纯文本提取：代码块剥离、data URL 剥离、截断。
- 大纲提取：忽略 fenced code block、层级顺序。
- 存储封装：用内存 mock 的 `chrome.storage.local` 测试增删改查、schema 读取、`rev` 冲突检测、索引重建。
- 搜索：标题命中、正文命中、无结果。

### 12.2 手动验收清单

1. 加载 `dist/`，新标签页显示 Nota，无控制台错误。
2. 新建、输入、刷新后内容仍在；`updatedAt` 顺序正确。
3. 切换笔记时上一页内容已保存。
4. 删除弹确认；删最后一篇后自动新建空白笔记。
5. 搜索标题和正文；无结果空状态正确。
6. 导入多个 `.md`，标题推导正确；导出后重新导入内容一致。
7. 粘贴 1 MB 图片成功并持久化；粘贴 3 MB 图片被拒绝并提示。
8. 数学公式和 Mermaid 离线渲染；DevTools 无网络请求。
9. 大纲点击滚动到对应标题。
10. 专注模式只高亮当前块；打字机模式输入时滚动跟随。
11. 即时/源码来回切换，内容、光标位置合理，不丢字；源码模式大纲可跳转，专注/打字机按钮置灰。
12. 主题跟随系统，手动切换后持久化；源码模式主题同步。
13. 快捷键生效，`Cmd/Ctrl+S` 不弹保存页面，`Cmd/Ctrl+Alt+N` 新建笔记。
14. 两个标签页打开同一笔记：一方修改后另一方无未保存内容时自动更新；双方都改时出现冲突横幅，不静默覆盖。
15. 所有按钮键盘可达，焦点可见。
16. 扩展权限只有 storage / unlimitedStorage。

## 13. 交付形态

- 源码仓库在 `/Users/imuge/Solo/nota`。
- README 写清 `npm install`、`npm run build`、加载 `dist/` 的步骤。
- 不发布 Chrome Web Store。
- 不做自动更新、不做签名打包。

## 14. 风险与待验证项

| 编号 | 风险 | 处理 |
|---|---|---|
| R1 | Vditor 的 Lute/资源在 MV3 CSP 下报错或被拦截 | 第一步做最小 spike：本地资源 + 默认 CSP 加载 IR 模式，验证数学、Mermaid、代码高亮；失败则调整 CSP 或换 Milkdown |
| R2 | Vditor 内部 DOM 与 IR 模式结构随版本变化，专注/打字机/大纲定位不稳 | 固定 Vditor 版本；DOM 选择器集中在一个模块，验收时逐项测 |
| R3 | 图片 base64 导致存储与渲染变慢 | 2 MB 单图上限；保存防抖；不在搜索时加载 data URL |
| R4 | CodeMirror 与 Vditor 的 CSS/快捷键冲突 | 两者互斥挂载；源码模式隐藏 Vditor 容器 |
| R5 | 新标签页要求快，Vditor 体积大 | 先渲染骨架；Vditor 动态 import；测量冷启动 |
| R6 | Vditor 源码/预览对原始 HTML 的 sanitize 行为不一致 | 关闭原始 HTML 渲染，验收时粘贴 `<script>` 与 `<img onerror>` 测试 |
| R7 | `rev` 冲突检测存在“读后写”竞态窗口 | 接受极小残余风险；不做跨标签页锁；冲突横幅优先于静默覆盖 |

## 15. 留给实现者的决定

- 具体 Vditor 工具栏条目与图标顺序。
- 大纲栏和状态栏的精确间距、图标形态。
- 图标设计（简单字母标或笔尖标）。
- Vitest 配置细节。
- 冷启动优化是否需要进一步拆包。
