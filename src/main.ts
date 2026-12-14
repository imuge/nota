import {
  DEFAULT_SETTINGS,
  NoteStore,
  RevConflictError,
  UnsupportedSchemaError,
  noteKey,
  type EditorMode,
  type NoteMeta,
  type NoteRecord,
  type Settings,
  type StorageArea,
  type ThemeSetting
} from './storage';
import { Autosave, type SaveOutcome, type SaveState } from './autosave';
import { initTheme, type EffectiveTheme } from './theme';
import { Sidebar } from './sidebar';
import { confirmDialog, showToast } from './dialogs';
import { createEditor, type EditorController } from './editor';
import type { SourceController } from './source-editor';
import { extractHeadings, mountOutline, type Heading } from './outline';
import { createFocusController } from './focus';
import { deriveTitle } from './title';
import { downloadMarkdown, exportFilename } from './download';
import { filterNotes } from './search';
import { ui } from './i18n';
import './styles/app.css';

function byId<T extends HTMLElement>(id: string): T {
  return document.querySelector<T>(`#${id}`)!;
}

const area: StorageArea = {
  get: (keys) =>
    chrome.storage.local.get(
      keys as string | string[] | null
    ) as unknown as Promise<Record<string, unknown>>,
  set: (items) => chrome.storage.local.set(items),
  remove: (keys) => chrome.storage.local.remove(keys)
};

function withStorageLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && 'locks' in navigator) {
    return navigator.locks.request('nota-v1-store', async () =>
      task()
    ) as Promise<T>;
  }
  return task();
}

const store = new NoteStore(area, { withLock: withStorageLock });

let settings: Settings = { ...DEFAULT_SETTINGS };
let metas: NoteMeta[] = [];
let activeNote: NoteRecord | null = null;
let activeId: string | null = null;
let editor: EditorController | null = null;
let source: SourceController | null = null;
let editorMode: EditorMode = 'ir';
let sidebar: Sidebar | null = null;
let themeCtl: ReturnType<typeof initTheme> | null = null;
let currentTheme: EffectiveTheme = 'light';
let query = '';
let autosave: Autosave | null = null;
let dirty = false;
let editVersion = 0;
let ownWriteRev: number | null = null;
let modeSwitching = false;
let outlineCtl: ReturnType<typeof mountOutline> | null = null;
let outlineTimer: number | undefined;
let headings: Heading[] = [];
let focusCtl: ReturnType<typeof createFocusController> | null = null;

const SAVE_STATUS_TEXT: Record<SaveState, string> = {
  dirty: ui.saveDirty,
  saving: ui.saveSaving,
  saved: ui.saveSaved,
  conflict: ui.saveConflict,
  error: ui.saveError
};

function updateWordCount(text: string): void {
  const withoutCode = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  const cjk = (withoutCode.match(/[㐀-鿿豈-﫿]/g) ?? []).length;
  const rest = withoutCode.replace(/[㐀-鿿豈-﫿]/g, ' ');
  const words =
    rest.match(/[A-Za-z0-9_]+(?:['’-][A-Za-z0-9_]+)*/g)?.length ?? 0;
  byId('word-count').textContent = `${cjk + words} 字`;
}

function setSaveStatus(text: string): void {
  byId('save-status').textContent = text;
}

function getActiveValue(): string {
  if (source) return source.getValue();
  return editor?.getValue() ?? activeNote?.content ?? '';
}

function setActiveContent(content: string): void {
  if (source) source.setValue(content);
  else editor?.setValue(content);
  scheduleOutline();
}

function applyOutlineVisibility(): void {
  byId('outline').hidden = !settings.outlineOpen || headings.length === 0;
}

function updateOutline(): void {
  headings = extractHeadings(getActiveValue());
  outlineCtl?.render(headings);
  applyOutlineVisibility();
}

function scheduleOutline(): void {
  window.clearTimeout(outlineTimer);
  outlineTimer = window.setTimeout(updateOutline, 300);
}

function handleOutlineSelect(heading: Heading): void {
  if (source) {
    source.scrollToLine(heading.line);
    return;
  }
  const root = document.querySelector<HTMLElement>(
    '.vditor-host:not(.is-hidden) .vditor-ir .vditor-reset'
  );
  if (!root) {
    showToast(ui.outlineLocateFailed);
    return;
  }
  const nodes = Array.from(
    root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')
  );
  const index = headings.findIndex(
    (item) => item.line === heading.line && item.text === heading.text
  );
  let target = index >= 0 ? nodes[index] : undefined;
  if (!target) {
    const wanted = heading.text.trim();
    target = nodes.find(
      (el) =>
        (el.textContent ?? '').replace(/^#{1,6}\s*/, '').trim() === wanted
    );
  }
  if (!target) {
    showToast(ui.outlineLocateFailed);
    return;
  }
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({
    block: 'start',
    behavior: reduce ? 'auto' : 'smooth'
  });
}

function handleEditorInput(): void {
  dirty = true;
  editVersion++;
  updateWordCount(getActiveValue());
  scheduleOutline();
  autosave?.schedule();
}

function focusActiveEditor(): void {
  if (source) source.focus();
  else editor?.focus();
}

function updateModeButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => {
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.mode === editorMode)
    );
  });
}

function setModeButtonsEnabled(enabled: boolean): void {
  document
    .querySelectorAll<HTMLButtonElement>('[data-mode]')
    .forEach((button) => {
      button.disabled = !enabled;
    });
}

async function enterSourceMode(): Promise<void> {
  if (!editor || source) return;
  const content = editor.getValue();
  const { createSourceEditor } = await import('./source-editor');
  const host = byId('editor-host');
  host.querySelector<HTMLElement>('.vditor-host')?.classList.add('is-hidden');
  source = createSourceEditor(host, {
    value: content,
    theme: currentTheme,
    onChange: handleEditorInput
  });
  updateWordCount(content);
  source.focus();
}

function enterIrMode(): void {
  if (!source) return;
  const content = source.getValue();
  source.destroy();
  source = null;
  byId('editor-host')
    .querySelector<HTMLElement>('.vditor-host')
    ?.classList.remove('is-hidden');
  editor?.setValue(content);
  editor?.focus();
  updateWordCount(content);
}

async function switchMode(next: EditorMode): Promise<void> {
  if (next === editorMode || modeSwitching) return;
  if (!editor || !(await flushSafely())) return;
  if (modeSwitching) return;
  modeSwitching = true;
  setModeButtonsEnabled(false);
  try {
    if (next === 'source') await enterSourceMode();
    else enterIrMode();
    editorMode = next;
    settings = { ...settings, mode: next };
    updateModeButtons();
    updateOutline();
    updateFocusAvailability();
    try {
      await store.updateSettings(settings);
    } catch {
      showToast(ui.saveError);
    }
  } catch {
    showToast(ui.editorLoadFailed);
  } finally {
    modeSwitching = false;
    setModeButtonsEnabled(Boolean(editor));
  }
}

function showConflictBanner(): void {
  byId('conflict-banner').hidden = false;
}

function hideConflictBanner(): void {
  byId('conflict-banner').hidden = true;
}

function renderSaveState(state: SaveState): void {
  setSaveStatus(SAVE_STATUS_TEXT[state]);
  if (state === 'conflict') showConflictBanner();
  if (state === 'saved') hideConflictBanner();
}

let saveQueue: Promise<unknown> = Promise.resolve();

function saveCurrent(): Promise<SaveOutcome> {
  const run = saveQueue.then(
    () => performSaveCurrent(),
    () => performSaveCurrent()
  );
  saveQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function performSaveCurrent(): Promise<SaveOutcome> {
  if (!dirty || !activeNote) return 'saved';
  const version = editVersion;
  const content = getActiveValue();
  if (content === activeNote.content) {
    if (editVersion === version) dirty = false;
    return 'saved';
  }
  ownWriteRev = activeNote.rev + 1;
  try {
    const saved = await store.save({ ...activeNote, content });
    activeNote = saved;
    if (editVersion === version) dirty = false;
    await refreshMetas();
    return 'saved';
  } catch (error) {
    ownWriteRev = null;
    if (error instanceof RevConflictError) {
      showConflictBanner();
      return 'conflict';
    }
    throw error;
  }
}

async function flushSafely(): Promise<boolean> {
  if (!autosave) return !dirty;
  await autosave.flush();
  return !dirty;
}

function handleStorageChanged(
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string
): void {
  if (areaName !== 'local' || !activeId || !activeNote) return;
  const change = changes[noteKey(activeId)];
  if (!change?.newValue) return;
  const incoming = change.newValue as NoteRecord;
  if (incoming.rev <= activeNote.rev) return;
  if (ownWriteRev !== null && incoming.rev <= ownWriteRev) return;

  const busy = dirty || (autosave !== null && autosave.getState() !== 'saved');
  if (busy) {
    showConflictBanner();
    setSaveStatus(ui.saveConflict);
    return;
  }
  activeNote = incoming;
  ownWriteRev = incoming.rev;
  setActiveContent(incoming.content);
  updateWordCount(incoming.content);
  setSaveStatus(ui.saveSaved);
  hideConflictBanner();
  void refreshMetas();
}

function renderSidebar(): void {
  sidebar?.render(filterNotes(metas, query), activeId);
}

async function refreshMetas(): Promise<void> {
  metas = (await store.load()).notes;
  renderSidebar();
}

function showBlocker(title: string, body: string): void {
  const blocker = byId('blocker');
  const box = document.createElement('div');
  box.className = 'blocker-box';
  const heading = document.createElement('h1');
  heading.textContent = title;
  const text = document.createElement('p');
  text.textContent = body;
  box.append(heading, text);
  blocker.replaceChildren(box);
  blocker.hidden = false;
  byId('app').hidden = true;
}

function updateSidebarToggle(): void {
  const button = byId<HTMLButtonElement>('sidebar-toggle');
  const collapsed = settings.sidebarCollapsed;
  button.setAttribute('aria-expanded', String(!collapsed));
  const label = collapsed ? ui.expandSidebar : ui.collapseSidebar;
  button.setAttribute('aria-label', label);
  button.title = label;
}

function updateThemeMenu(): void {
  document
    .querySelectorAll<HTMLButtonElement>('[data-theme-setting]')
    .forEach((button) => {
      button.setAttribute(
        'aria-checked',
        String(button.dataset.themeSetting === settings.theme)
      );
    });
}

function updateViewToggles(): void {
  document
    .querySelectorAll<HTMLButtonElement>('[data-view-toggle]')
    .forEach((button) => {
      const key = button.dataset.viewToggle as keyof Settings;
      button.setAttribute('aria-checked', String(Boolean(settings[key])));
    });
}

function updateFocusAvailability(): void {
  const disabled = !editor || editorMode === 'source';
  document
    .querySelectorAll<HTMLButtonElement>('[data-view-toggle]')
    .forEach((button) => {
      button.disabled = disabled;
    });
}

async function selectNote(id: string): Promise<void> {
  if (!id || id === activeId) return;
  if (!(await flushSafely())) return;
  const note = await store.loadNote(id);
  if (!note) {
    try {
      await store.delete(id);
    } catch {
      // Best-effort ghost-entry cleanup; next load can rebuild the index.
    }
    showToast(ui.loadFailed);
    await refreshMetas();
    return;
  }
  activeNote = note;
  activeId = id;
  ownWriteRev = note.rev;
  dirty = false;
  editVersion++;
  setActiveContent(note.content);
  updateWordCount(note.content);
  setSaveStatus(ui.saveSaved);
  renderSidebar();
}

async function createNote(): Promise<void> {
  if (!(await flushSafely())) return;
  try {
    const note = await store.create('');
    activeNote = note;
    activeId = note.id;
    ownWriteRev = note.rev;
    dirty = false;
    editVersion++;
    autosave?.markSaved();
    await refreshMetas();
    setActiveContent('');
    updateWordCount('');
    setSaveStatus(ui.saveSaved);
    focusActiveEditor();
  } catch {
    showToast(ui.saveError);
  }
}

async function deleteNote(id: string): Promise<void> {
  const meta = metas.find((item) => item.id === id);
  const confirmed = await confirmDialog({
    title: ui.deleteNoteTitle,
    body: ui.deleteNoteBody(meta?.title || ui.untitled),
    confirmText: ui.deleteConfirm,
    danger: true
  });
  if (!confirmed) return;
  if (id === activeId && !(await flushSafely())) return;
  try {
    await store.delete(id);
    await refreshMetas();
    if (activeId === id) {
      if (metas.length === 0) {
        const created = await store.create('');
        await refreshMetas();
        activeNote = created;
        activeId = created.id;
      } else {
        const next = metas[0];
        activeNote = await store.loadNote(next.id);
        activeId = next.id;
      }
      ownWriteRev = activeNote?.rev ?? null;
      dirty = false;
      editVersion++;
      autosave?.markSaved();
      setActiveContent(activeNote?.content ?? '');
      updateWordCount(activeNote?.content ?? '');
      setSaveStatus(ui.saveSaved);
    }
    renderSidebar();
  } catch {
    showToast(ui.saveError);
  }
}

function setSearch(nextQuery: string): void {
  query = nextQuery;
  renderSidebar();
}

function focusSearch(): void {
  if (settings.sidebarCollapsed) {
    settings = { ...settings, sidebarCollapsed: false };
    sidebar?.setCollapsed(false);
    updateSidebarToggle();
    void store.updateSettings(settings).catch(() => showToast(ui.saveError));
  }
  const input = document.querySelector<HTMLInputElement>('.search-input');
  input?.focus();
  input?.select();
}

async function exportCurrent(): Promise<void> {
  if (!activeId || !activeNote) return;
  if (!(await flushSafely())) return;
  const content = getActiveValue();
  const title = metas.find((meta) => meta.id === activeId)?.title ?? deriveTitle(content);
  downloadMarkdown(content, exportFilename(title, activeId));
}

async function handleImportFiles(files: File[]): Promise<void> {
  if (files.length === 0) return;
  if (!(await flushSafely())) return;
  const entries: Array<{ name: string; text: string }> = [];
  for (const file of files) {
    try {
      entries.push({ name: file.name, text: await file.text() });
    } catch {
      showToast(ui.importFailed(file.name));
    }
  }
  if (entries.length === 0) return;
  try {
    const created = await store.importFiles(entries);
    await refreshMetas();
    const first = created[0];
    const note = await store.loadNote(first.id);
    if (!note) return;
    activeNote = note;
    activeId = note.id;
    ownWriteRev = note.rev;
    dirty = false;
    editVersion++;
    autosave?.markSaved();
    setActiveContent(note.content);
    updateWordCount(note.content);
    setSaveStatus(ui.saveSaved);
    renderSidebar();
    focusActiveEditor();
  } catch {
    showToast(ui.saveError);
  }
}

function showShortcutsDialog(): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'nota-dialog shortcuts-dialog';
  const heading = document.createElement('h2');
  heading.textContent = ui.shortcutsTitle;

  const list = document.createElement('dl');
  list.className = 'shortcuts-list';
  const rows: Array<[string, string]> = [
    ['Cmd/Ctrl + Alt + N', ui.shortcutNew],
    ['Cmd/Ctrl + Shift + F', ui.shortcutSearch],
    ['Cmd/Ctrl + E', ui.shortcutExport],
    ['Cmd/Ctrl + S', ui.shortcutSave]
  ];
  for (const [keys, label] of rows) {
    const dt = document.createElement('dt');
    const kbd = document.createElement('kbd');
    kbd.textContent = keys;
    dt.appendChild(kbd);
    const dd = document.createElement('dd');
    dd.textContent = label;
    list.append(dt, dd);
  }

  const hint = document.createElement('p');
  hint.className = 'shortcuts-hint';
  hint.textContent = ui.shortcutsEditorHint;

  const actions = document.createElement('div');
  actions.className = 'dialog-actions';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-primary';
  close.textContent = ui.shortcutsClose;
  close.addEventListener('click', () => dialog.close());
  actions.appendChild(close);

  dialog.addEventListener('close', () => dialog.remove());
  dialog.append(heading, list, hint, actions);
  document.body.appendChild(dialog);
  dialog.showModal();
  close.focus();
}

function bindStaticHandlers(): void {
  byId('export-btn').addEventListener('click', () => {
    void exportCurrent();
  });

  const moreMenu = byId<HTMLDetailsElement>('more-menu');
  moreMenu.querySelectorAll<HTMLButtonElement>('[data-more]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.more;
      moreMenu.open = false;
      if (action === 'import') {
        byId<HTMLInputElement>('import-input').click();
      } else if (action === 'delete') {
        if (activeId) void deleteNote(activeId);
      } else if (action === 'shortcuts') {
        showShortcutsDialog();
      }
    });
  });

  const importInput = byId<HTMLInputElement>('import-input');
  importInput.addEventListener('change', () => {
    const files = Array.from(importInput.files ?? []);
    importInput.value = '';
    void handleImportFiles(files);
  });

  document.addEventListener(
    'keydown',
    (event) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      if (event.altKey && !event.shiftKey && event.code === 'KeyN') {
        event.preventDefault();
        void createNote();
        return;
      }
      if (event.shiftKey && !event.altKey && event.code === 'KeyF') {
        event.preventDefault();
        focusSearch();
        return;
      }
      if (!event.altKey && !event.shiftKey && event.code === 'KeyE') {
        event.preventDefault();
        void exportCurrent();
        return;
      }
      if (!event.altKey && !event.shiftKey && event.code === 'KeyS') {
        event.preventDefault();
        void (async () => {
          const ok = await flushSafely();
          if (ok) {
            showToast(ui.autoSaved);
          } else if (autosave?.getState() === 'conflict') {
            showToast(ui.saveConflict);
          } else {
            showToast(ui.saveError);
          }
        })();
      }
    },
    true
  );

  byId('conflict-load').addEventListener('click', async () => {
    if (!activeId) return;
    const confirmed = await confirmDialog({
      title: '载入其他标签页的版本',
      body: '本页未保存的修改将丢失，确定载入吗？',
      confirmText: '载入',
      danger: true
    });
    if (!confirmed) return;
    await autosave?.whenIdle();
    if (!activeId) return;
    const stored = await store.loadNote(activeId);
    if (!stored) {
      showToast(ui.loadFailed);
      return;
    }
    activeNote = stored;
    ownWriteRev = stored.rev;
    dirty = false;
    editVersion++;
    autosave?.markSaved();
    setActiveContent(stored.content);
    updateWordCount(stored.content);
    setSaveStatus(ui.saveSaved);
    hideConflictBanner();
    void refreshMetas();
  });

  byId('conflict-keep').addEventListener('click', async () => {
    if (!activeNote || !activeId) return;
    try {
      await autosave?.whenIdle();
      if (!activeNote || !activeId) return;
      const stored = await store.loadNote(activeId);
      activeNote = { ...activeNote, rev: stored?.rev ?? 0 };
      dirty = true;
      editVersion++;
      autosave?.cancel();
      const outcome = await saveCurrent();
      if (outcome === 'saved') {
        autosave?.markSaved();
        hideConflictBanner();
      }
    } catch {
      showToast(ui.saveError);
    }
  });

  window.addEventListener('blur', () => {
    void autosave?.flush();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void autosave?.flush();
  });

  document
    .querySelectorAll<HTMLButtonElement>('[data-mode]')
    .forEach((button) => {
      button.addEventListener('click', () => {
        void switchMode(button.dataset.mode as EditorMode);
      });
    });

  const viewMenu = byId<HTMLDetailsElement>('view-menu');
  viewMenu.querySelectorAll<HTMLButtonElement>('[data-theme-setting]').forEach((button) => {
    button.addEventListener('click', async () => {
      const value = button.dataset.themeSetting as ThemeSetting;
      viewMenu.open = false;
      if (value === settings.theme) return;
      const previous = settings;
      settings = { ...settings, theme: value };
      try {
        await store.updateSettings(settings);
        themeCtl?.refresh();
        updateThemeMenu();
      } catch {
        settings = previous;
        themeCtl?.refresh();
        showToast(ui.saveError);
      }
    });
  });

  viewMenu.querySelectorAll<HTMLButtonElement>('[data-view-toggle]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      const key = button.dataset.viewToggle as 'focusMode' | 'typewriterMode';
      settings = { ...settings, [key]: !settings[key] };
      if (key === 'focusMode') focusCtl?.setFocus(settings.focusMode);
      else focusCtl?.setTypewriter(settings.typewriterMode);
      updateViewToggles();
      try {
        await store.updateSettings(settings);
      } catch {
        showToast(ui.saveError);
      }
    });
  });

  byId('sidebar-toggle').addEventListener('click', async () => {
    settings = {
      ...settings,
      sidebarCollapsed: !settings.sidebarCollapsed
    };
    sidebar?.setCollapsed(settings.sidebarCollapsed);
    updateSidebarToggle();
    try {
      await store.updateSettings(settings);
    } catch {
      showToast(ui.saveError);
    }
  });

  byId('outline-toggle').addEventListener('click', async () => {
    settings = { ...settings, outlineOpen: !settings.outlineOpen };
    byId<HTMLButtonElement>('outline-toggle').setAttribute(
      'aria-pressed',
      String(settings.outlineOpen)
    );
    applyOutlineVisibility();
    try {
      await store.updateSettings(settings);
    } catch {
      showToast(ui.saveError);
    }
  });

  document.addEventListener('click', (event) => {
    const target = event.target as Node | null;
    document
      .querySelectorAll<HTMLDetailsElement>('details.menu[open]')
      .forEach((menu) => {
        if (!target || !menu.contains(target)) menu.open = false;
      });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    document
      .querySelectorAll<HTMLDetailsElement>('details.menu[open]')
      .forEach((menu) => {
        menu.open = false;
      });
  });
}

async function mountEditor(): Promise<void> {
  const host = byId<HTMLDivElement>('editor-host');
  const mountNoteId = activeId;
  const mountContent = activeNote?.content ?? '';
  host.innerHTML = `<div class="editor-loading">${ui.loadingEditor}</div>`;
  try {
    editor = await createEditor(host, {
      value: mountContent,
      theme: currentTheme,
      onInput: handleEditorInput
    });
    setModeButtonsEnabled(true);
    editorMode = settings.mode;
    updateModeButtons();
    if (editorMode === 'source') {
      await enterSourceMode();
    } else {
      editor.focus();
    }
    const outlineToggle = byId<HTMLButtonElement>('outline-toggle');
    outlineToggle.disabled = false;
    outlineToggle.setAttribute('aria-pressed', String(settings.outlineOpen));
    if (!focusCtl) focusCtl = createFocusController(byId('editor-host'));
    focusCtl.setFocus(settings.focusMode);
    focusCtl.setTypewriter(settings.typewriterMode);
    updateViewToggles();
    updateFocusAvailability();
    const latestContent = activeNote?.content ?? '';
    if (activeId !== mountNoteId || latestContent !== mountContent) {
      setActiveContent(latestContent);
      updateWordCount(latestContent);
      updateOutline();
      focusActiveEditor();
    } else {
      updateOutline();
    }
  } catch (error) {
    setModeButtonsEnabled(false);
    host.replaceChildren();
    const box = document.createElement('div');
    box.className = 'editor-error';
    const heading = document.createElement('h2');
    heading.textContent = ui.editorLoadFailed;
    const detail = document.createElement('p');
    detail.textContent = error instanceof Error ? error.message : String(error);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn';
    retry.textContent = ui.retry;
    retry.addEventListener('click', () => window.location.reload());
    box.append(heading, detail, retry);
    host.append(box);
  }
}

async function init(): Promise<void> {
  bindStaticHandlers();

  let loaded: { notes: NoteMeta[]; settings: Settings };
  try {
    loaded = await store.load();
  } catch (error) {
    if (error instanceof UnsupportedSchemaError) {
      showBlocker(ui.schemaUnsupported, ui.schemaUnsupportedBody);
    } else {
      showBlocker(
        ui.loadFailed,
        error instanceof Error ? error.message : String(error)
      );
    }
    return;
  }

  settings = loaded.settings;
  metas = loaded.notes;

  autosave = new Autosave({
    delayMs: 800,
    save: saveCurrent,
    onState: renderSaveState
  });
  chrome.storage.onChanged.addListener(handleStorageChanged);

  sidebar = new Sidebar(byId('sidebar'), {
    onSelect: (id) => void selectNote(id),
    onCreate: () => void createNote(),
    onDelete: (id) => void deleteNote(id),
    onSearch: setSearch
  });
  sidebar.setCollapsed(settings.sidebarCollapsed);
  updateSidebarToggle();

  themeCtl = initTheme(
    () => settings.theme,
    (theme) => {
      currentTheme = theme;
      editor?.setTheme(theme);
      source?.setTheme(theme);
    }
  );
  updateThemeMenu();
  updateViewToggles();

  outlineCtl = mountOutline(byId('outline'), handleOutlineSelect);
  outlineCtl.render([]);

  if (metas.length === 0) {
    activeNote = await store.create('');
    await refreshMetas();
  } else {
    const first = metas[0];
    activeNote = await store.loadNote(first.id);
    if (!activeNote) {
      activeNote = await store.create('');
      await refreshMetas();
    }
  }
  activeId = activeNote.id;
  ownWriteRev = activeNote.rev;

  updateWordCount(activeNote.content ?? '');
  setSaveStatus(ui.saveSaved);
  renderSidebar();
  await mountEditor();
}

void init().catch((error) => {
  showBlocker(
    ui.loadFailed,
    error instanceof Error ? error.message : String(error)
  );
});
