# Chrome Web Store listing — Nota

## Name

Nota — Markdown 新标签页

## Summary (≤132 chars)

把新标签页变成 Markdown 编辑器：即时渲染、源码模式、本地保存，无账号、无同步。

## Category

Productivity

## Language

中文（简体）

## Detailed description

Nota 把 Chrome 新标签页变成一篇随时可写的 Markdown 笔记。

**功能**

- 即时渲染（Vditor IR）：标题、列表、表格、任务列表、代码高亮、KaTeX 公式、Mermaid 图表
- 一键切换源码模式（CodeMirror 6）
- 多笔记侧栏：搜索、新建、删除
- 大纲、专注模式、打字机模式
- 粘贴/拖入图片（png/jpeg/gif/webp，单张 ≤ 2 MB）
- 导入/导出 `.md`，导出保留图片
- 浅色/深色/跟随系统主题
- 多标签页编辑同一笔记时检测版本冲突

**本地优先**

笔记、设置与图片只保存在本机 `chrome.storage.local`。无账号、无云端同步、无分析统计、无网络请求。卸载扩展即删除全部数据。

**快捷键**

- `Cmd/Ctrl + Alt + N` 新建笔记
- `Cmd/Ctrl + Shift + F` 搜索笔记
- `Cmd/Ctrl + E` 导出当前笔记
- `Cmd/Ctrl + S` 立即保存并提示

**说明**

Nota 需要替换 Chrome 默认新标签页。同一时间只能有一个扩展接管新标签页；若已使用其他新标签页扩展，请先禁用。

## Screenshots (1280×800)

1. `store/screenshots/01-light.png` — 浅色即时渲染
2. `store/screenshots/02-dark.png` — 深色主题
3. `store/screenshots/03-source.png` — 源码模式
4. `store/screenshots/04-code.png` — 代码与 Mermaid
5. `store/screenshots/05-mermaid.png` — 图表

## Store icon

`public/icons/128.png`

## Promo tile (optional)

`store/promo-440x280.png`

## Single purpose

Replaces Chrome's new tab page with a local-first Markdown note editor.

## Permission justifications

- `storage`: Saves the user's notes, note index, and settings locally in `chrome.storage.local`. Data never leaves the device.
- `unlimitedStorage`: Lifts Chrome's 10 MB `chrome.storage.local` limit so notes containing embedded images (each capped at 2 MB) can always be saved. No data is transmitted or collected.
- New tab override (`chrome_url_overrides.newtab`): Required for the extension's single purpose — replacing the new tab page with the Markdown editor. Uses the standard URL Overrides API.

No host permissions. No content scripts. No background service worker. No remote code, CDN, analytics, or network requests.

## Privacy practices answers

- **Does the item collect or use user data?** No. Notes and settings are stored only in local extension storage on the user's device. Nothing is transmitted to the developer or third parties.
- **Remote code:** No. All JavaScript, CSS, fonts, KaTeX, Mermaid, and editor assets are bundled in the extension package.
- **Data sale:** No.
- **Privacy policy URL:** `TODO: https://<public-url>/nota/privacy-policy.html`
- **Support URL / email:** `TODO: <support email or URL>`
- **Trader status (EU DSA):** choose `Non-trader` if publishing as an individual/non-commercial developer; otherwise provide trader details.

## Publishing steps

1. Register at <https://chrome.google.com/webstore/devconsole>, pay the one-time US$5 fee, enable 2-Step Verification, and verify the contact email.
2. Create a new item and upload `store/nota-1.0.0.zip` (manifest at ZIP root).
3. Paste the listing text above; upload icon, 5 screenshots, and promo tile.
4. Complete the Privacy practices tab with the answers above and the public privacy-policy URL.
5. Fill in support contact and trader status.
6. Submit for review. First review usually takes 1–7 business days.
7. After approval, install from the store, open a new tab, and test notes, images, export, and shortcuts in normal Chrome.
