# Nota Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个接管 Chrome 新标签页、交互接近 MarkText 的本地 Markdown 笔记扩展。

**Architecture:** MV3 扩展页 + Vite 原生 TypeScript。Vditor 负责即时渲染，CodeMirror 6 负责单栏源码模式；`NoteStore` 封装 `chrome.storage.local`，带 `rev` 冲突检测；UI 由 `main.ts` 装配侧栏、编辑器、大纲和状态栏。

**Tech Stack:** Chrome MV3、Vite 7、TypeScript 5.9、Vditor 4.0.1、CodeMirror 6、Vitest 4。

**Spec:** `docs/superpowers/specs/2026-12-14-nota-new-tab-design.md`

## Global Constraints

- Manifest V3；`chrome_url_overrides.newtab`；无 content script、无 background、无 host permission。
- 权限只有 `storage`、`unlimitedStorage`。
- 运行时零网络请求；Vditor/KaTeX/Mermaid/字体全部本地打包，`cdn` 指向 `chrome.runtime.getURL('vditor')`。
- Vditor 固定 `4.0.1`。
- 笔记只存 `chrome.storage.local`，键前缀 `nota:v1:`。
- 单张图片上限 `2 * 1024 * 1024` 字节，data URL 内嵌。
- 自动保存防抖 `800` ms；标题推导、搜索文本、大纲行号规则以 spec 为准。
- 界面文案简体中文，集中在 `src/i18n.ts`。
- 不渲染原始 HTML；不执行脚本；外链 `noopener noreferrer`。
- 从 Task 2 起，每个任务结束必须 `npm test` 和 `npm run typecheck` 通过，再提交；Task 1 只需 `npm run typecheck`。

## Review Focus

- **两标签页同时编辑同一笔记**：不得静默覆盖；无改动自动载入，有改动显示冲突横幅。测试归属 Task 5。
- **粘贴超过 2 MB 的图片或存储写入失败**：必须明确报错、保留正文和 dirty 状态，不丢字。测试归属 Task 3、Task 8。
- **即时/源码模式切换时存在未保存内容**：切换前 flush，内容不得丢失或重复。测试归属 Task 5、Task 6 手动验收。
- **粘贴原始 HTML、`<script>`、`<img onerror>`、`javascript:` 链接**：不得在扩展页执行。测试归属 Task 8 手动验收。
- **meta 缺失、损坏、或 meta 写入后正文写入失败**：索引可重建，重试不产生假冲突，笔记不可消失。测试归属 Task 3。

---

### Task 1: 项目骨架与 Vditor/MV3 冒烟验证

**Files:**
- Create: `.gitignore`
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `public/manifest.json`
- Create: `newtab.html`
- Create: `scripts/copy-vditor.mjs`
- Create: `src/main.ts`
- Create: `src/styles/app.css`

**Interfaces:**
- Consumes: 无。
- Produces: 可加载的 `dist/`，证明 Vditor、KaTeX、Mermaid、代码高亮在 MV3 默认 CSP 下本地可用；后续任务复用构建配置。

- [ ] **Step 1: 初始化仓库与 npm 项目**

```bash
cd /Users/imuge/Solo/nota
git init
npm init -y
```

`.gitignore`:

```
node_modules/
dist/
public/vditor/
```

- [ ] **Step 2: 安装依赖**

```bash
npm install vditor@4.0.1
npm install -D vite@7.3.8 typescript@5.9.3 vitest@4.1.12 @types/chrome
```

`package.json` scripts：

```json
"scripts": {
  "dev": "node scripts/copy-vditor.mjs && vite build --watch",
  "build": "node scripts/copy-vditor.mjs && vite build",
  "test": "vitest run",
  "typecheck": "tsc --noEmit"
}
```

- [ ] **Step 3: 写 Vite 与 TypeScript 配置**

`vite.config.ts`：`build.outDir = 'dist'`，`build.emptyOutDir = true`，`build.rollupOptions.input = 'newtab.html'`，`build.target = 'es2022'`。

`tsconfig.json`：`strict: true`、`target: ES2022`、`module: ESNext`、`moduleResolution: Bundler`、`types: ["chrome"]`、`lib: ["ES2022", "DOM", "DOM.Iterable"]`、`noEmit: true`。

- [ ] **Step 4: 写 Vditor 本地资源复制脚本**

`scripts/copy-vditor.mjs`：删除 `public/vditor/dist`，递归复制 `node_modules/vditor/dist` 到 `public/vditor/dist`。

目标结构必须是：

```
public/vditor/dist/js/lute/lute.min.js
public/vditor/dist/css/...
public/vditor/dist/js/i18n/...
```

- [ ] **Step 5: 写最小 MV3 扩展与 Vditor 冒烟页**

`public/manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Nota",
  "version": "0.1.0",
  "chrome_url_overrides": { "newtab": "newtab.html" },
  "permissions": ["storage", "unlimitedStorage"]
}
```

`newtab.html`：包含 `<div id="app"></div>` 与 `<script type="module" src="/src/main.ts"></script>`。

`src/main.ts` 初始化 Vditor：

```ts
import Vditor from 'vditor';
import 'vditor/dist/index.css';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = '<div id="editor"></div>';
let vditor: Vditor;
vditor = new Vditor('editor', {
  cdn: chrome.runtime.getURL('vditor'),
  mode: 'ir',
  height: '100%',
  cache: { enable: false },
  toolbar: [
    'headings', 'bold', 'italic', 'strike', '|',
    'list', 'ordered-list', 'check', 'quote', 'code', 'inline-code', '|',
    'link', 'table', 'upload', '|', 'undo', 'redo'
  ],
  preview: {
    math: { engine: 'KaTeX' },
    mermaid: true,
    markdown: { sanitize: true }
  },
  after: () => {
    vditor.setValue('# Nota\n\n行内公式 $x^2$\n\n```mermaid\ngraph TD; A-->B;\n```\n\n```ts\nconst x: number = 1;\n```');
  }
});
```

`src/styles/app.css`：`html, body, #app { height: 100%; margin: 0; }`，`#editor { height: 100%; }`。

- [ ] **Step 6: 构建并加载扩展验证**

```bash
npm run build
```

在 `chrome://extensions` 开启开发者模式，加载 `dist/`，新建标签页。必须确认：

- 编辑器可输入，标题/列表即时渲染。
- 公式、Mermaid、TypeScript 代码块正常渲染。
- DevTools Console 无 CSP 报错。
- DevTools Network 过滤 `https://` 无任何请求；如出现，记录 URL 并修正本地资源路径。
- 若 Vditor 在默认 CSP 下无法加载，**停止**，报告实际错误，不得擅自换引擎。

- [ ] **Step 7: 验证快捷键可拦截性**

在 `src/main.ts` 临时加 `keydown` 监听，记录 `Cmd/Ctrl+Alt+N`、`Cmd/Ctrl+Shift+F`、`Cmd/Ctrl+E`、`Cmd/Ctrl+S` 是否触发并 `preventDefault`。只记录结果，随后删除监听。被浏览器占用的组合从后续任务中删除。

- [ ] **Step 8: 提交**

```bash
npm run typecheck
git add .gitignore package.json package-lock.json tsconfig.json vite.config.ts scripts/copy-vditor.mjs public/manifest.json newtab.html src/main.ts src/styles/app.css docs/
git commit -m "chore: scaffold MV3 extension and verify Vditor locally"
```

---

### Task 2: 标题、搜索文本与大纲提取

**Files:**
- Create: `src/title.ts`
- Create: `src/outline.ts`
- Test: `tests/title.test.ts`
- Test: `tests/outline.test.ts`

**Interfaces:**
- Consumes: 无。
- Produces:
  - `deriveTitle(content: string): string`
  - `slugify(title: string): string`
  - `toSearchText(content: string): string`
  - `interface Heading { level: number; text: string; line: number }`
  - `extractHeadings(markdown: string): Heading[]`，`line` 为 0 起始行号。
  - `stripFencedCode(markdown: string): string`，把 fenced code block 内容替换为空行但保留行数。

- [ ] **Step 1: 写失败的测试**

`tests/title.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { deriveTitle, slugify, toSearchText } from '../src/title';

describe('deriveTitle', () => {
  it('优先取第一个 H1，包括不在首行的 H1', () => {
    expect(deriveTitle('正文\n# 标题\n更多')).toBe('标题');
  });
  it('没有 H1 时取第一个非空非代码行并去掉标记', () => {
    expect(deriveTitle('```\n# 不是标题\n```\n\n**正文** 第一行')).toBe('正文 第一行');
  });
  it('去掉链接与行内标记', () => {
    expect(deriveTitle('**加粗** 与 [链接](https://x.com)')).toBe('加粗 与 链接');
  });
  it('没有内容时回退为未命名', () => {
    expect(deriveTitle('\n\n')).toBe('未命名');
  });
});

describe('slugify', () => {
  it('英文转小写连字符', () => expect(slugify('Hello World')).toBe('hello-world'));
  it('保留中文', () => expect(slugify('中文 标题')).toBe('中文-标题'));
  it('非法字符折叠为连字符', () => expect(slugify('a/b:c?*')).toBe('a-b-c'));
  it('空标题返回空串', () => expect(slugify('   ')).toBe(''));
});

describe('toSearchText', () => {
  it('去掉代码块、图片地址和标记，保留可见文字', () => {
    const src = '# 标题\n\n```js\nconst x = 1\n```\n\n![图](data:image/png;base64,AAAA) **正文**';
    expect(toSearchText(src)).toBe('标题 图 正文');
  });
  it('截断到 2000 字', () => {
    expect(toSearchText('a'.repeat(2500))).toHaveLength(2000);
  });
});
```

`tests/outline.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { extractHeadings } from '../src/outline';

describe('extractHeadings', () => {
  it('提取层级、文本和 0 起始行号，忽略代码块与无空格井号', () => {
    const md = '# 一\n## 二\n```\n# 代码\n```\n### 三 #\n#标签';
    expect(extractHeadings(md)).toEqual([
      { level: 1, text: '一', line: 0 },
      { level: 2, text: '二', line: 1 },
      { level: 3, text: '三', line: 5 }
    ]);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/title.test.ts tests/outline.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 `src/title.ts` 与 `src/outline.ts`**

`title.ts` 导出 `stripFencedCode`、`deriveTitle`、`slugify`、`toSearchText`：

- `stripFencedCode` 识别行首 ``` 或 ~~~ 围栏，围栏内非换行字符替换为空格，保留换行。
- `deriveTitle` 先 `stripFencedCode`，找第一个 `/^#\s+(.+?)\s*#*\s*$/`；否则找第一个非空行；用一条 `stripInline` 去掉标题井号、列表符、引用符、强调符、行内代码反引号、`[文字](url)` 保留文字、`![alt](url)` 保留 alt；空白折叠；空则 `未命名`。
- `slugify` 转小写，把 `[^\p{L}\p{N}]+` 折叠为 `-`，去首尾 `-`。
- `toSearchText` 用 `stripFencedCode`，删除 data URL（保留 alt），去掉 Markdown 标记，折叠空白，`slice(0, 2000)`。

`outline.ts` 先调用 `stripFencedCode`，按行匹配 `/^(#{1,6})\s+(.+?)\s*#*\s*$/`，忽略 `#标签`。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/title.test.ts tests/outline.test.ts`
Expected: PASS。

- [ ] **Step 5: 类型检查并提交**

```bash
npm run typecheck
git add src/title.ts src/outline.ts tests/title.test.ts tests/outline.test.ts
git commit -m "feat: add title, search text, and outline extraction"
```

---

### Task 3: 存储层、索引与冲突检测

**Files:**
- Create: `src/types.ts`
- Create: `src/storage.ts`
- Test: `tests/fakes.ts`
- Test: `tests/storage.test.ts`

**Interfaces:**
- Consumes: `deriveTitle`、`toSearchText` from `src/title.ts`。
- Produces:

```ts
export type EditorMode = 'ir' | 'source';
export type ThemeSetting = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemeSetting;
  focusMode: boolean;
  typewriterMode: boolean;
  sidebarCollapsed: boolean;
  outlineOpen: boolean;
  mode: EditorMode;
}

export interface NoteRecord {
  id: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  rev: number;
}

export interface NoteMeta {
  id: string;
  title: string;
  updatedAt: number;
  searchText: string;
}

export const DEFAULT_SETTINGS: Settings;
export const META_KEY = 'nota:v1:meta';
export function noteKey(id: string): string;

export interface StorageArea {
  get(keys: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export class RevConflictError extends Error {
  constructor(public readonly storedRev: number);
}

export class UnsupportedSchemaError extends Error {}

export class NoteStore {
  constructor(area: StorageArea);
  load(): Promise<{ notes: NoteMeta[]; settings: Settings }>;
  loadNote(id: string): Promise<NoteRecord | null>;
  create(content?: string): Promise<NoteRecord>;
  save(note: NoteRecord): Promise<NoteRecord>;
  delete(id: string): Promise<void>;
  updateSettings(settings: Settings): Promise<void>;
  importFiles(files: Array<{ name: string; text: string }>): Promise<NoteRecord[]>;
}
```

- [ ] **Step 1: 写内存存储替身**

`tests/fakes.ts` 导出 `memoryArea(seed?: Record<string, unknown>): StorageArea & { data: Record<string, unknown> }`，实现 `get`、`set`、`remove`，行为对齐 `chrome.storage.local`：`get(null)` 返回全部，`get(keys)` 只返回存在的键。

- [ ] **Step 2: 写失败的测试**

`tests/storage.test.ts` 至少覆盖：

```ts
it('空存储返回默认设置和空索引');
it('create 写入 rev=1 和索引，loadNote 可读回');
it('save 递增 rev、更新标题和搜索文本');
it('使用旧 rev 保存抛出 RevConflictError，并带 storedRev');
it('delete 同时删除正文和索引');
it('meta 缺失时从 note:* 重建索引');
it('schemaVersion 非 1 抛出 UnsupportedSchemaError');
it('updateSettings 只改 settings');
it('importFiles 用 H1 或文件名生成标题');
it('正文写入失败后重试不产生假冲突');
```

关键断言：

```ts
const stored = await store.create('# 标题');
expect(stored.rev).toBe(1);
expect((await store.load()).notes[0]).toMatchObject({ id: stored.id, title: '标题' });

const saved = await store.save({ ...stored, content: '# 新标题' });
expect(saved.rev).toBe(2);
await expect(store.save(stored)).rejects.toMatchObject({ storedRev: 2 });
```

“正文写入失败”测试：用一个包装 `StorageArea` 的替身，让下一次写入 `nota:v1:note:*` 抛错；`store.save` 先写 meta 成功、正文失败并 reject；随后用同一个旧 `rev` 再 `save`，应成功得到 `rev=2`。

- [ ] **Step 3: 运行测试确认失败**

Run: `npx vitest run tests/storage.test.ts`
Expected: FAIL，`Cannot find module '../src/storage'`。

- [ ] **Step 4: 实现 `src/types.ts` 与 `src/storage.ts`**

实现规则：

- `load()` 读取 `META_KEY`；缺失或索引损坏时调用 `rebuildIndex()`。
- `rebuildIndex()` 用 `area.get(null)` 扫描 `nota:v1:note:` 前缀，`deriveTitle`/`toSearchText` 重建，按 `updatedAt` 倒序写回 meta。
- `save(note)` 先 `loadNote(note.id)`；存在且 `stored.rev !== note.rev` 时抛 `RevConflictError(stored.rev)`。新记录 `rev = note.rev + 1`、`updatedAt = Date.now()`。**先写 meta，再写正文。**
- `create()` 用 `crypto.randomUUID()`，`rev = 1`，写入方式同上。
- `delete()` 先更新 meta 索引，再 `remove` 正文。
- `importFiles()` 逐个 `create()`，标题用 `deriveTitle(text)`；标题为“未命名”时用文件名去扩展名。
- `settings` 读取时与 `DEFAULT_SETTINGS` 合并，缺失字段用默认值。
- 不导出内部 meta 结构；只通过方法访问。

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run tests/storage.test.ts`
Expected: PASS，10 个测试全绿。

- [ ] **Step 6: 类型检查并提交**

```bash
npm run typecheck
git add src/types.ts src/storage.ts tests/fakes.ts tests/storage.test.ts
git commit -m "feat: add local note store with revision conflict detection"
```

---

### Task 4: 应用外壳、侧栏、主题与编辑器挂载

**Files:**
- Create: `src/i18n.ts`
- Create: `src/theme.ts`
- Create: `src/sidebar.ts`
- Create: `src/dialogs.ts`
- Create: `src/editor.ts`
- Modify: `newtab.html`
- Modify: `src/main.ts`
- Modify: `src/styles/app.css`
- Test: `tests/theme.test.ts`

**Interfaces:**
- Consumes: `NoteStore`、`NoteMeta`、`NoteRecord`、`Settings`、`ThemeSetting`。
- Produces:

```ts
export function effectiveTheme(setting: ThemeSetting, prefersDark: boolean): 'light' | 'dark';

export class Sidebar {
  constructor(root: HTMLElement, opts: {
    onSelect(id: string): void;
    onCreate(): void;
    onDelete(id: string): void;
    onSearch(query: string): void;
  });
  render(notes: NoteMeta[], activeId: string | null): void;
  setCollapsed(collapsed: boolean): void;
  destroy(): void;
}

export function confirmDialog(opts: {
  title: string;
  body: string;
  confirmText: string;
  danger?: boolean;
}): Promise<boolean>;

export function showToast(message: string): void;

export interface EditorController {
  getValue(): string;
  setValue(markdown: string): void;
  focus(): void;
  setTheme(theme: 'light' | 'dark'): void;
  destroy(): void;
}

export function createEditor(parent: HTMLElement, opts: {
  value: string;
  theme: 'light' | 'dark';
  onInput: () => void;
}): Promise<EditorController>;
```

- [ ] **Step 1: 写主题测试**

`tests/theme.test.ts`:

```ts
import { expect, it } from 'vitest';
import { effectiveTheme } from '../src/theme';

it('system 跟随 prefers-color-scheme，显式设置优先', () => {
  expect(effectiveTheme('system', true)).toBe('dark');
  expect(effectiveTheme('system', false)).toBe('light');
  expect(effectiveTheme('light', true)).toBe('light');
  expect(effectiveTheme('dark', false)).toBe('dark');
});
```

Run: `npx vitest run tests/theme.test.ts` → FAIL。

- [ ] **Step 2: 实现主题、文案、对话框**

- `theme.ts`：`effectiveTheme`；`applyTheme(theme)` 设置 `document.documentElement.dataset.theme`；`initTheme(getSetting)` 监听 `matchMedia('(prefers-color-scheme: dark)')`，只在 `system` 时重算。
- `i18n.ts`：集中放侧栏、菜单、状态栏、确认框、错误提示文案。
- `dialogs.ts`：`confirmDialog` 创建 `<dialog>`，确定返回 `true`，取消/Esc 返回 `false`；`danger` 时确认按钮用红色。`showToast(message)` 同文件实现，3 秒自动消失，可被下一次调用替换。

- [ ] **Step 3: 实现侧栏**

`sidebar.ts` 渲染：品牌名、新建按钮、搜索框、`ul` 笔记列表（`aria-label`）、空状态。列表项显示标题与相对时间；当前项有 `aria-current="true"` 和高亮 class。搜索输入 150 ms 防抖后调用 `onSearch`。删除按钮阻止事件冒泡。

- [ ] **Step 4: 实现 Vditor 包装器**

`editor.ts` 用 Task 1 的配置创建 Vditor，额外：

- 用 `await import('vditor')` 动态加载，先渲染应用外壳再挂编辑器；加载失败时 reject，由 `main.ts` 显示“编辑器加载失败”错误页，不留白屏。
- 关闭 Vditor 自带模式切换与缓存。
- 监听编辑器输入调用 `opts.onInput`。
- `setValue()` 设置 `suppressInput` 标志，忽略 Vditor 因程序化赋值触发的 input 事件，下一个动画帧后复位；避免外部载入被误判为用户编辑并回写。
- `setTheme('light'|'dark')` 调 Vditor 主题 API；若 API 需要内容主题名，浅色用 `light`/`github`，深色用 `dark`/`github-dark`，以 Task 1 实测结果为准。
- 外链渲染后统一加 `target="_blank" rel="noopener noreferrer"`；Vditor 有 `link.target` 配置则直接配置，没有则在 IR 根元素上做一次属性修正。
- `destroy()` 调 `vditor.destroy()`。

- [ ] **Step 5: 搭 HTML 与 CSS**

`newtab.html` 结构：`#sidebar`、`#main`、顶栏（侧栏按钮、模式分段控件占位、大纲按钮、视图菜单、导出按钮、更多菜单）、`#editor-host`、`#statusbar`、`#outline`、`#conflict-banner`。模式、菜单按钮先渲染但暂不接线。

`app.css` 落实 spec 色板、字体、240px 侧栏、720px 内容列、状态栏、空状态、`prefers-reduced-motion`、焦点样式。

- [ ] **Step 6: 在 `main.ts` 装配只读外壳**

- 用 `chrome.storage.local` 实现 `StorageArea`。
- `NoteStore.load()`；无笔记时 `create()` 一篇空白笔记；选中最近更新笔记。
- 捕获 `UnsupportedSchemaError`：隐藏正常 UI，显示阻断错误页“数据版本不支持，请升级 Nota”，不写入任何数据。
- Sidebar 回调：新建、选择、删除（`confirmDialog` 后删除并重选）、搜索过滤。
- 挂载 `createEditor`，加载当前笔记内容；`onInput` 暂只把状态栏标为“未保存”，Task 5 接自动保存。
- 主题：读取 `settings.theme`，`applyTheme`；顶栏视图菜单先只做主题切换并 `store.updateSettings`。
- 挂载完成后把焦点放到编辑器末尾；新建笔记同样聚焦末尾。侧栏点击不抢编辑器焦点。
- 先渲染侧栏骨架，再 `await createEditor`；期间编辑器区域显示轻量占位，不阻塞首屏。

- [ ] **Step 7: 构建与手动验证**

```bash
npm run build
```

加载 `dist/`，确认：

- 新标签页显示侧栏与编辑器，无控制台错误。
- 新建、切换、删除笔记；删除有自定义对话框。
- 搜索过滤标题和正文。
- 浅色/深色/跟随系统切换正确，刷新后保持。
- 1280px 宽下侧栏 240px、正文列约 720px；900px 宽下不横向滚动。

- [ ] **Step 8: 测试、类型检查并提交**

```bash
npm test
npm run typecheck
git add src/i18n.ts src/theme.ts src/sidebar.ts src/dialogs.ts src/editor.ts newtab.html src/main.ts src/styles/app.css tests/theme.test.ts
git commit -m "feat: add app shell, sidebar, theme, and Vditor mount"
```

---

### Task 5: 自动保存、状态栏与多标签页冲突

**Files:**
- Create: `src/autosave.ts`
- Test: `tests/autosave.test.ts`
- Modify: `src/main.ts`
- Modify: `src/styles/app.css`

**Interfaces:**
- Consumes: `NoteStore`、`RevConflictError`、`EditorController`。
- Produces:

```ts
export type SaveOutcome = 'saved' | 'conflict';
export type SaveState = 'dirty' | 'saving' | 'saved' | 'conflict' | 'error';

export interface AutosaveOptions {
  delayMs: number;
  save: () => Promise<SaveOutcome>;
  onState: (state: SaveState) => void;
}

export class Autosave {
  constructor(options: AutosaveOptions);
  schedule(): void;
  flush(): Promise<void>;
  cancel(): void;
  getState(): SaveState;
}
```

- [ ] **Step 1: 写失败的测试**

`tests/autosave.test.ts` 使用 `vi.useFakeTimers()`：

```ts
it('连续 schedule 只在 800ms 后保存一次');
it('flush 立即保存并等待完成');
it('保存进行中再次 schedule，结束后补一次保存');
it('保存抛错时状态为 error，dirty 保留，下次 schedule 重试');
it('save 返回 conflict 时状态为 conflict，不当作 error');
it('cancel 后定时器不再触发');
```

关键断言：

```ts
autosave.schedule();
autosave.schedule();
await vi.advanceTimersByTimeAsync(799);
expect(save).not.toHaveBeenCalled();
await vi.advanceTimersByTimeAsync(1);
expect(save).toHaveBeenCalledTimes(1);
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/autosave.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 `Autosave`**

要求：一个定时器；`schedule()` 清旧定时器、置 `dirty`、发 `dirty`；到点后串行执行 `save()`；执行中再次 `schedule` 只置脏，当前完成后补跑一次；`flush()` 取消防抖并等待当前保存和补跑；`save` 抛错设 `error` 并保留脏；返回 `conflict` 设 `conflict` 并保留脏；成功清脏并设 `saved`。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/autosave.test.ts`
Expected: PASS。

- [ ] **Step 5: 在 `main.ts` 接入保存**

- 维护 `activeNote: NoteRecord | null`、`editor: EditorController`、`autosave: Autosave`。
- `saveCurrent(): Promise<SaveOutcome>`：无 dirty 返回 `saved`；取当前内容，`store.save({ ...activeNote, content })`；成功更新 `activeNote`、刷新侧栏 meta；捕获 `RevConflictError` 显示冲突横幅并返回 `conflict`；其他错误向上抛。
- 切换笔记、`visibilitychange` 为 hidden、窗口 `blur` 前 `await autosave.flush()`。
- 切换笔记时若 flush 返回 `conflict`，中止切换并保留当前编辑器内容，直到冲突横幅解决；不允许用新笔记覆盖内存中的未保存正文。
- 状态栏：`dirty` → `未保存`，`saving` → `保存中…`，`saved` → `已保存`，`conflict` → `有未保存冲突`，`error` → `保存失败`。
- 冲突横幅：`载入其他标签页的版本` 二次确认后读取存储并替换编辑器内容；`保留本页` 读取存储当前 `rev`，把 `activeNote.rev` 更新为存储值后强制保存。
- 订阅 `chrome.storage.onChanged`：只处理 `nota:v1:note:<activeId>`。新值 `rev > activeNote.rev` 且当前不 dirty 时载入；dirty 时只显示冲突横幅，不覆盖。忽略自己写入触发的同 rev 事件。外部载入用 `editor.setValue()` 的输入抑制，避免把程序化赋值当成用户编辑再回写。

- [ ] **Step 6: 两个标签页手动验证**

1. 标签页 A、B 都打开同一笔记。
2. A 输入并等 1 秒；B 无未保存改动 → B 自动显示 A 的内容。
3. 两边同时输入 → 后保存的一方出现冲突横幅，正文不被静默覆盖。
4. 点“载入其他标签页的版本” → 二次确认后内容替换。
5. 点“保留本页” → 本页内容写入，另一边出现冲突横幅。

- [ ] **Step 7: 测试、类型检查并提交**

```bash
npm test
npm run typecheck
git add src/autosave.ts tests/autosave.test.ts src/main.ts src/styles/app.css
git commit -m "feat: add autosave and multi-tab conflict handling"
```

---

### Task 6: 源码模式（CodeMirror 6）

**Files:**
- Create: `src/source-editor.ts`
- Modify: `src/editor.ts`
- Modify: `src/main.ts`
- Modify: `src/styles/app.css`

**Interfaces:**
- Consumes: `EditorController`、`Autosave`。
- Produces:

```ts
export interface SourceController {
  getValue(): string;
  setValue(value: string): void;
  focus(): void;
  setTheme(theme: 'light' | 'dark'): void;
  scrollToLine(line0: number): void;
  destroy(): void;
}

export function createSourceEditor(parent: HTMLElement, opts: {
  value: string;
  theme: 'light' | 'dark';
  onChange: () => void;
}): SourceController;
```

- [ ] **Step 1: 安装 CodeMirror 依赖**

```bash
npm install @codemirror/state @codemirror/view @codemirror/lang-markdown @codemirror/language @codemirror/commands
```

- [ ] **Step 2: 实现 `source-editor.ts`**

CodeMirror 配置：`markdown()`、`EditorView.lineWrapping`、`highlightActiveLine`、`history()`、`defaultKeymap`、`historyKeymap`，行号关闭，字号与行高对齐编辑器。`EditorView.updateListener` 在 `docChanged` 时调 `onChange`。主题用 `EditorView.theme({...}, { dark })`，色值取 spec 色板。`scrollToLine(line0)` 用 `view.state.doc.line(line0 + 1).from` 设置选区并 `EditorView.scrollIntoView(..., { y: 'center' })`。

- [ ] **Step 3: 接入模式切换**

- 模式分段控件切换 `settings.mode` 并 `store.updateSettings`。
- 两种切换都先 `await autosave.flush()`；返回 `conflict` 时中止切换并保留当前编辑器，先解决冲突。
- 进入源码：取 `editor.getValue()`；隐藏/卸载 Vditor；创建 SourceController；隐藏 Vditor 工具栏；专注/打字机按钮 `disabled`。
- 返回即时：取 `source.getValue()`；销毁 SourceController；`editor.setValue()`；恢复工具栏与按钮。
- 自动保存读取“当前活动编辑器”的值，新增 `getActiveValue()`。
- 切换过程中不触发多余保存；内容为空也要正常切换。

- [ ] **Step 4: 手动验证**

- 即时模式输入中文、列表、公式 → 切源码，文本完整且是原始 Markdown。
- 源码模式修改 → 切回即时，渲染正确。
- 来回切换 10 次不丢字、不重复。
- 源码模式撤销/重做只作用于源码编辑器；切回即时后 Vditor 内容为最新。
- 专注/打字机按钮在源码模式置灰。
- 刷新后恢复上次模式。

- [ ] **Step 5: 测试、类型检查并提交**

```bash
npm test
npm run typecheck
git add src/source-editor.ts src/editor.ts src/main.ts src/styles/app.css package.json package-lock.json
git commit -m "feat: add CodeMirror source mode"
```

---

### Task 7: 大纲面板

**Files:**
- Modify: `src/outline.ts`
- Modify: `src/main.ts`
- Modify: `src/styles/app.css`

**Interfaces:**
- Consumes: `extractHeadings`、`Heading`、`EditorController`、`SourceController`。
- Produces:

```ts
export function mountOutline(
  container: HTMLElement,
  onSelect: (heading: Heading) => void
): { render(headings: Heading[]): void; destroy(): void };
```

- [ ] **Step 1: 实现 `mountOutline`**

渲染 `ul`，按 `level` 设置左缩进；空标题数组时容器隐藏；当前模式切换后保留大纲内容。`render` 重建列表，按钮带 `data-line`，点击调 `onSelect`。

- [ ] **Step 2: 接入即时模式跳转**

输入后 300 ms 防抖 `extractHeadings(getActiveValue())`。即时模式点击：查询 `#editor-host .vditor-ir .vditor-reset` 下所有 `h1,h2,h3,h4,h5,h6`，用标题在数组中的序号取对应元素，`scrollIntoView({ block: 'start', behavior: 'smooth' })`。数量不匹配时按标题文本做一次精确匹配，仍失败则忽略点击并 `showToast('无法定位标题')`，不抛错。

- [ ] **Step 3: 接入源码模式跳转**

源码模式点击调 `source.scrollToLine(heading.line)`，光标放到该行行首。

- [ ] **Step 4: 手动验证**

- 多级标题大纲缩进正确；代码块里的 `#` 不出现。
- 即时模式点击滚动到对应标题。
- 源码模式点击把对应行滚到视口中央并放置光标。
- 空文档/只有正文时大纲隐藏。
- 顶栏大纲按钮可开关，状态持久化。

- [ ] **Step 5: 测试、类型检查并提交**

```bash
npm test
npm run typecheck
git add src/outline.ts src/main.ts src/styles/app.css
git commit -m "feat: add outline panel with mode-aware navigation"
```

---

### Task 8: 图片粘贴与渲染安全

**Files:**
- Create: `src/image.ts`
- Test: `tests/image.test.ts`
- Modify: `src/editor.ts`
- Modify: `src/main.ts`
- Modify: `src/styles/app.css`

**Interfaces:**
- Consumes: Vditor 实例、`showToast`。
- Produces:

```ts
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export class ImageTooLargeError extends Error {}
export class UnsupportedImageError extends Error {}
export async function fileToDataUrl(file: File): Promise<string>;
```

- [ ] **Step 1: 写失败的测试**

`tests/image.test.ts`:

```ts
it('图片超过 2MB 抛出 ImageTooLargeError');
it('非 png/jpeg/gif/webp 抛出 UnsupportedImageError');
it('png 返回 data:image/png;base64 前缀');
```

用 Node 的 `File` 构造测试数据：`new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], 'big.png', { type: 'image/png' })`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/image.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 `fileToDataUrl`**

先检查 `file.type` 白名单与 `file.size`，再用 `FileReader.readAsDataURL` 包装成 Promise，读取失败 reject。

- [ ] **Step 4: 接入 Vditor 上传/粘贴**

使用 Vditor `upload.handler`（以 Task 1 实测 API 为准）：

- 逐个文件 `await fileToDataUrl`，`vditor.insertValue(`\n![${file.name}](${dataUrl})\n`)`。
- 超限/类型错误：`showToast` 明确文案，返回错误字符串，不插入。
- 不满足 2 MB 时不压缩、不转图床。
- 若 Vditor `upload.handler` 无法插入 data URL，改为在 `.vditor-ir` 上监听 `paste`/`drop`，阻止默认行为，插入后回到编辑器光标处；不得引入上传请求。

- [ ] **Step 5: 手动验证**

- 粘贴 100 KB png → 图片显示；刷新后仍在；导出 `.md` 含 data URL。
- 粘贴 3 MB png → 提示“图片超过 2 MB，未插入”，正文其余内容不受影响。
- 粘贴 gif、webp 正常；粘贴 pdf 被拒绝。
- 在即时模式粘贴 `<img src=x onerror="document.title='xss'">` 与 `<script>document.title='xss'</script>` → 不执行，标题不变，Console 无脚本错误。
- 插入 `[链接](javascript:alert(1))` → 点击不执行脚本。

- [ ] **Step 6: 测试、类型检查并提交**

```bash
npm test
npm run typecheck
git add src/image.ts tests/image.test.ts src/editor.ts src/main.ts src/styles/app.css
git commit -m "feat: add inline image paste with size limits"
```

---

### Task 9: 专注模式与打字机模式

**Files:**
- Create: `src/focus.ts`
- Modify: `src/editor.ts`
- Modify: `src/main.ts`
- Modify: `src/styles/app.css`

**Interfaces:**
- Consumes: `EditorController`、`Settings`。
- Produces:

```ts
export function createFocusController(editorRoot: HTMLElement): {
  setFocus(enabled: boolean): void;
  setTypewriter(enabled: boolean): void;
  destroy(): void;
};
```

- [ ] **Step 1: 让编辑器暴露 IR 根元素**

`EditorController` 增加 `getIrElement(): HTMLElement | null`，返回 `.vditor-ir` 容器。

- [ ] **Step 2: 实现 `focus.ts`**

- 顶层块选择器：`.vditor-ir .vditor-reset > *`。
- 专注：`document.addEventListener('selectionchange')`，选区锚点在编辑器内时，找最近的顶层块并加 `nota-focus-current`；其余块由 CSS `opacity: .3`；关闭时清除 class 与根标记。
- 打字机：监听编辑器 `input`（非点击）；取光标所在块，若为空块用块本身 `getBoundingClientRect()`；计算相对 `.vditor-ir` 滚动容器的目标偏移，使块中心位于容器高度 40%；`requestAnimationFrame` 合并滚动；`prefers-reduced-motion` 时 `behavior: 'auto'`，否则 `smooth`。
- CSS 加 120 ms opacity 过渡；`html[data-theme]` 下不改变块布局，避免滚动抖动。

- [ ] **Step 3: 接入设置**

顶栏视图菜单中的专注/打字机项为复选；切换写 `settings` 并持久化；源码模式时两项 disabled，切换回即时后按设置恢复。打字机只在即时模式生效。

- [ ] **Step 4: 手动验证**

- 专注模式：光标所在段落清晰，其余段落变淡；移动光标后高亮跟随。
- 关闭专注后所有块恢复。
- 打字机模式：连续回车/输入时，光标行稳定在视口约 40%；鼠标点击不触发跳动。
- 两种模式同时开启正常；降低系统动效设置后滚动不卡顿。
- 源码模式按钮置灰；切回即时恢复之前开关。

- [ ] **Step 5: 测试、类型检查并提交**

```bash
npm test
npm run typecheck
git add src/focus.ts src/editor.ts src/main.ts src/styles/app.css
git commit -m "feat: add focus and typewriter modes"
```

---

### Task 10: 导入、导出、菜单与快捷键

**Files:**
- Create: `src/download.ts`
- Test: `tests/download.test.ts`
- Modify: `src/main.ts`
- Modify: `src/i18n.ts`
- Modify: `src/styles/app.css`

**Interfaces:**
- Consumes: `NoteStore.importFiles`、`slugify`、`showToast`、`confirmDialog`。
- Produces:

```ts
export function exportFilename(title: string, id: string): string;
export function downloadMarkdown(content: string, filename: string): void;
```

- [ ] **Step 1: 写失败的测试**

`tests/download.test.ts`:

```ts
it('用 slug 标题生成文件名');
it('空标题或未命名回退 note-<id 前 6 位>.md');
it('中文标题保留中文');
```

断言示例：`exportFilename('Hello World', 'abcdef123') === 'hello-world.md'`；`exportFilename('未命名', 'abcdef123') === 'note-abcdef.md'`；`exportFilename('', 'abcdef123') === 'note-abcdef.md'`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/download.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现下载与导入**

- `downloadMarkdown`：`Blob([content], { type: 'text/markdown;charset=utf-8' })` → `URL.createObjectURL` → 临时 `<a download>` → 点击 → `revokeObjectURL`。
- 顶栏“更多”菜单：`导入 .md`、`删除当前笔记`、`快捷键说明`。
- 导出文件名的规则：`slugify(title)` 非空且标题不是“未命名”时用 slug；否则用 `note-<id 前 6 位>`。
- 导入：先 `await autosave.flush()`，返回 `conflict` 则中止；隐藏 `<input type="file" accept=".md,.markdown,text/markdown,text/plain" multiple>`；读取 `file.text()`；调 `store.importFiles([{ name, text }])`；刷新侧栏并选中第一篇；失败逐文件 toast。
- 导出：`await autosave.flush()` 后取当前原文，调 `exportFilename` 与 `downloadMarkdown`。
- 删除当前笔记：复用 `confirmDialog`，删后重选或新建。
- 快捷键在 `document` 上处理：`Cmd/Ctrl+Alt+N` 新建，`Cmd/Ctrl+Shift+F` 聚焦搜索（不用 `Cmd/Ctrl+K`，留给编辑器插入链接），`Cmd/Ctrl+E` 导出，`Cmd/Ctrl+S` 阻止默认并 toast `已自动保存`。Task 1 实测被浏览器占用的组合直接删除。
- 快捷键说明用 `<dialog>` 列出实际生效的组合，不列无效项。

- [ ] **Step 4: 手动验证**

- 导入单个/多个 `.md`：标题取 H1，否则取文件名；内容完整；当前笔记先 flush。
- 导出后重新导入，内容一致；中文标题文件名合法。
- 更多菜单三项都可用；删除有确认。
- 快捷键逐条测试；`Cmd/Ctrl+S` 不弹保存页面。
- 搜索框聚焦时快捷键不误触发输入。

- [ ] **Step 5: 测试、类型检查并提交**

```bash
npm test
npm run typecheck
git add src/download.ts tests/download.test.ts src/main.ts src/i18n.ts src/styles/app.css
git commit -m "feat: add md import/export, menus, and shortcuts"
```

---

### Task 11: 图标、README 与最终验收

**Files:**
- Create: `scripts/make-icons.py`
- Create: `public/icons/16.png`
- Create: `public/icons/32.png`
- Create: `public/icons/48.png`
- Create: `public/icons/128.png`
- Create: `public/icons/icon.svg`
- Modify: `public/manifest.json`
- Create: `README.md`

**Interfaces:**
- Consumes: 全部已完成功能。
- Produces: 可交付的 `dist/` 与使用说明。

- [ ] **Step 1: 生成图标**

`scripts/make-icons.py` 用已安装的 Pillow：深色圆角方块背景 + 白色抽象 “N” 折线，绘制 128px，再用 `resize(LANCZOS)` 输出 48/32/16。运行：

```bash
python3 scripts/make-icons.py
```

在 `public/manifest.json` 加：

```json
"icons": {
  "16": "icons/16.png",
  "32": "icons/32.png",
  "48": "icons/48.png",
  "128": "icons/128.png"
}
```

- [ ] **Step 2: 写 README**

包含：功能、安装步骤（`npm install`、`npm run build`、加载 `dist/`）、数据位置与权限说明、快捷键、已知限制（无本地文件、无同步、图片 2 MB、无回收站）、开发命令。

- [ ] **Step 3: 全量构建与自动检查**

```bash
npm test
npm run typecheck
npm run build
```

Expected: 测试全绿、类型无错误、`dist/` 含 `manifest.json`、`newtab.html`、`icons/`、`vditor/dist/js/lute/lute.min.js`。

- [ ] **Step 4: 按 spec §12.2 手动验收**

逐条执行 16 项，重点复查：

- 两个标签页冲突横幅。
- 模式切换不丢字。
- 图片上限与脚本注入。
- 大纲两种模式跳转。
- 专注/打字机。
- Network 面板无外部请求。
- `chrome://extensions` 权限只有 `storage`、`unlimitedStorage`。

任何一项失败，修复后重跑该条与相关自动测试，再继续。

- [ ] **Step 5: 提交**

```bash
git add scripts/make-icons.py public/icons public/manifest.json README.md
git commit -m "docs: add icons and usage guide"
```

---

## Self-Review Notes

- Spec 覆盖：新标签页、多笔记、IR、源码、数学、Mermaid、图片、大纲、专注/打字机、导入导出、主题、多标签冲突、隐私、错误处理、测试均有对应任务。
- 未覆盖项：spec §15 留给实现者的视觉细节与图标形态，由 Task 4、Task 11 自行决定。
- 类型一致性：`NoteRecord.rev`、`RevConflictError.storedRev`、`save(): Promise<SaveOutcome>`、`SourceController.scrollToLine(line0)` 在前后任务中同名同义。
- 手动项无法由 Vitest 覆盖，已写入对应任务的验证步骤与最终验收。
