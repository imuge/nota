# Nota

接管 Chrome 新标签页的本地 Markdown 编辑器，交互参照 MarkText：打开新标签即写，即时渲染，可切源码，多笔记侧栏、大纲、专注与打字机模式。数据只存在本机，不发起任何网络请求。

## 功能

- 新标签页即编辑器，多笔记，侧栏搜索、新建、删除。
- Vditor 即时渲染（IR）模式，支持 Markdown、表格、任务列表、代码高亮、KaTeX 公式、Mermaid 图表。
- CodeMirror 6 单栏源码模式，与即时模式一键切换。
- 粘贴/拖入图片，内嵌为 data URL，单张上限 2 MB。
- 大纲面板，即时/源码模式均可跳转。
- 专注模式、打字机模式。
- 导入 `.md`、导出当前笔记为 `.md`。
- 浅色/深色/跟随系统主题。
- 多标签页编辑同一笔记时检测版本冲突，不静默覆盖。

## 安装

```bash
cd /Users/imuge/Solo/nota
npm install
npm run build
```

1. 打开 `chrome://extensions`。
2. 开启右上角“开发者模式”。
3. 点击“加载已解压的扩展程序”，选择 `dist/` 目录。
4. 新建标签页，显示 Nota。

重新构建后，在 `chrome://extensions` 点击 Nota 的刷新按钮即可生效。

## 使用与快捷键

- 侧栏 `＋` 新建笔记；悬停笔记项显示删除按钮。
- 顶栏 `即时 / 源码` 切换编辑模式。
- `视图` 菜单：专注模式、打字机模式、主题。
- `更多` 菜单：导入 `.md`、删除当前笔记、快捷键说明。
- 顶栏导出按钮导出当前笔记。

应用级快捷键：

| 快捷键 | 作用 |
| --- | --- |
| `Cmd/Ctrl + Alt + N` | 新建笔记 |
| `Cmd/Ctrl + Shift + F` | 聚焦搜索（侧栏折叠时自动展开） |
| `Cmd/Ctrl + E` | 导出当前笔记 |
| `Cmd/Ctrl + S` | 立即保存并提示“已自动保存” |

编辑器内格式快捷键（如 `Cmd/Ctrl + B` 粗体、`Cmd/Ctrl + I` 斜体）由 Vditor 提供。

## 数据与权限

- 所有笔记保存在 `chrome.storage.local`，键前缀 `nota:v1:`。
- 权限只有 `storage`、`unlimitedStorage`。
- 无账号、无同步、无遥测、无外部网络请求。
- 图片以 data URL 存在 Markdown 正文中，`unlimitedStorage` 用于解除 10 MB 存储配额。
- 卸载扩展会删除全部本地笔记。

## 已知限制

- 不读取本地 `.md` 文件或文件夹；只能导入/导出。
- 不做云同步与跨设备同步。
- 单张图片上限 2 MB，不压缩、不转图床。
- 删除笔记没有回收站，确认后无法撤销。
- 不渲染原始 HTML，避免脚本执行。
- 多标签页并发使用 `rev` 检测；两个标签页同一瞬间首次写入仍有极小竞态窗口。
- 只支持桌面版 Chrome，首版只有简体中文界面。

## 开发

```bash
npm run dev        # 复制 Vditor 本地资源并监听构建到 dist/
npm test           # Vitest 单元测试
npm run typecheck  # TypeScript 检查
npm run build      # 生成可加载的 dist/
```

源码结构：

```
newtab.html              新标签页骨架
public/manifest.json     MV3 清单
public/icons/            扩展图标
scripts/copy-vditor.mjs  复制 Vditor 资源到 public/vditor/dist
scripts/make-icons.py    生成图标（需要 Python Pillow）
src/main.ts              应用状态与交互装配
src/editor.ts            Vditor 即时渲染包装、图片粘贴
src/source-editor.ts     CodeMirror 6 源码模式
src/storage.ts           chrome.storage.local 封装、索引、rev 冲突检测
src/autosave.ts          800 ms 防抖自动保存状态机
src/outline.ts           标题提取与大纲渲染
src/focus.ts             专注与打字机模式
src/title.ts             标题推导、slug、搜索文本
src/image.ts             图片校验与 data URL 转换
src/download.ts          导出文件名与下载
src/sidebar.ts           侧栏列表与搜索
src/dialogs.ts           确认框与提示
src/theme.ts             主题解析
src/i18n.ts              界面文案
tests/                   Vitest 测试
docs/                    设计与实现计划
```

设计文档：`docs/superpowers/specs/2026-12-14-nota-new-tab-design.md`
