import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  META_KEY,
  NoteStore,
  RevConflictError,
  UnsupportedSchemaError,
  noteKey,
  type StorageArea
} from '../src/storage';
import { memoryArea } from './fakes';

describe('NoteStore', () => {
  it('空存储返回默认设置和空索引', async () => {
    const store = new NoteStore(memoryArea());
    const { notes, settings } = await store.load();
    expect(notes).toEqual([]);
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('create 写入 rev=1 和索引，loadNote 可读回', async () => {
    const store = new NoteStore(memoryArea());
    const note = await store.create('# 标题');
    expect(note.rev).toBe(1);
    expect(await store.loadNote(note.id)).toEqual(note);
    expect((await store.load()).notes[0]).toMatchObject({
      id: note.id,
      title: '标题'
    });
  });

  it('save 递增 rev、更新标题和搜索文本', async () => {
    const store = new NoteStore(memoryArea());
    const note = await store.create('# 标题');
    const saved = await store.save({ ...note, content: '# 新标题\n\n正文' });
    expect(saved.rev).toBe(2);
    const { notes } = await store.load();
    expect(notes[0]).toMatchObject({
      id: note.id,
      title: '新标题',
      searchText: '新标题 正文'
    });
  });

  it('使用旧 rev 保存抛出 RevConflictError，并带 storedRev', async () => {
    const store = new NoteStore(memoryArea());
    const stored = await store.create('a');
    await store.save({ ...stored, content: 'b' });
    await expect(store.save(stored)).rejects.toBeInstanceOf(RevConflictError);
    await expect(store.save(stored)).rejects.toMatchObject({ storedRev: 2 });
  });

  it('delete 同时删除正文和索引', async () => {
    const store = new NoteStore(memoryArea());
    const note = await store.create('a');
    await store.delete(note.id);
    expect(await store.loadNote(note.id)).toBeNull();
    expect((await store.load()).notes).toEqual([]);
  });

  it('meta 缺失时从 note:* 重建索引', async () => {
    const area = memoryArea({
      [noteKey('orphan')]: {
        id: 'orphan',
        content: '# 重建\n\n正文',
        createdAt: 1,
        updatedAt: 2,
        rev: 3
      }
    });
    const store = new NoteStore(area);
    const { notes } = await store.load();
    expect(notes).toEqual([
      { id: 'orphan', title: '重建', updatedAt: 2, searchText: '重建 正文' }
    ]);
  });

  it('schemaVersion 非 1 抛出 UnsupportedSchemaError', async () => {
    const area = memoryArea({
      [META_KEY]: {
        schemaVersion: 2,
        noteIndex: [],
        settings: DEFAULT_SETTINGS
      }
    });
    const store = new NoteStore(area);
    await expect(store.load()).rejects.toBeInstanceOf(UnsupportedSchemaError);
  });

  it('updateSettings 只改 settings', async () => {
    const store = new NoteStore(memoryArea());
    await store.create('# 保留');
    const next = { ...DEFAULT_SETTINGS, theme: 'dark' as const, focusMode: true };
    await store.updateSettings(next);
    const loaded = await store.load();
    expect(loaded.settings).toEqual(next);
    expect(loaded.notes).toHaveLength(1);
    expect(loaded.notes[0].title).toBe('保留');
  });

  it('importFiles 用 H1 或文件名生成标题', async () => {
    const store = new NoteStore(memoryArea());
    const imported = await store.importFiles([
      { name: 'a.md', text: '# 文件标题\n正文' },
      { name: 'b.md', text: '正文无标题' }
    ]);
    expect(imported).toHaveLength(2);
    const { notes } = await store.load();
    expect(notes.map((n) => n.title).sort()).toEqual(['b', '文件标题']);
  });

  it('正文写入失败后重试不产生假冲突', async () => {
    const base = memoryArea();
    let failNext = false;
    const area: StorageArea = {
      get: (keys) => base.get(keys),
      async set(items) {
        if (
          failNext &&
          Object.keys(items).some((key) => key.startsWith('nota:v1:note:'))
        ) {
          failNext = false;
          throw new Error('disk full');
        }
        await base.set(items);
      },
      remove: (keys) => base.remove(keys)
    };
    const store = new NoteStore(area);
    const note = await store.create('a');
    failNext = true;
    await expect(store.save({ ...note, content: 'b' })).rejects.toThrow('disk full');
    const retried = await store.save({ ...note, content: 'b' });
    expect(retried.rev).toBe(2);
    expect((await store.load()).notes[0].title).toBe('b');
  });

  it('meta 为损坏对象 {} 时重建索引而不是阻断', async () => {
    const area = memoryArea({
      [META_KEY]: {},
      [noteKey('n1')]: {
        id: 'n1',
        content: '# 可恢复',
        createdAt: 1,
        updatedAt: 2,
        rev: 1
      }
    });
    const store = new NoteStore(area);
    const loaded = await store.load();
    expect(loaded.notes).toHaveLength(1);
    expect(loaded.notes[0].title).toBe('可恢复');
  });

  it('索引条目损坏时重建索引', async () => {
    const area = memoryArea({
      [META_KEY]: {
        schemaVersion: 1,
        noteIndex: [null, { id: 1 }, { id: 'x' }],
        settings: DEFAULT_SETTINGS
      },
      [noteKey('n2')]: {
        id: 'n2',
        content: '# 重建条目',
        createdAt: 1,
        updatedAt: 3,
        rev: 1
      }
    });
    const store = new NoteStore(area);
    const loaded = await store.load();
    expect(loaded.notes).toHaveLength(1);
    expect(loaded.notes[0].id).toBe('n2');
  });

  it('create 正文写入失败时清理索引幽灵', async () => {
    const base = memoryArea();
    const area: StorageArea = {
      get: (keys) => base.get(keys),
      async set(items) {
        if (Object.keys(items).some((key) => key.startsWith('nota:v1:note:'))) {
          throw new Error('note write failed');
        }
        await base.set(items);
      },
      remove: (keys) => base.remove(keys)
    };
    const store = new NoteStore(area);
    await expect(store.create('ghost')).rejects.toThrow('note write failed');
    const loaded = await store.load();
    expect(loaded.notes).toEqual([]);
  });

  it('delete 正文删除失败时保留索引', async () => {
    const base = memoryArea();
    const store = new NoteStore(base);
    const note = await store.create('keep');
    const failing: StorageArea = {
      get: (keys) => base.get(keys),
      set: (items) => base.set(items),
      async remove() {
        throw new Error('remove failed');
      }
    };
    const failingStore = new NoteStore(failing);
    await expect(failingStore.delete(note.id)).rejects.toThrow('remove failed');
    expect((await store.load()).notes).toHaveLength(1);
  });

  it('跨实例共享锁时并发保存和设置更新不互相覆盖', async () => {
    const base = memoryArea();
    let tail: Promise<unknown> = Promise.resolve();
    const sharedLock = <T,>(task: () => Promise<T>): Promise<T> => {
      const run = tail.then(task, task);
      tail = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    };
    const a = new NoteStore(base, { withLock: sharedLock });
    const b = new NoteStore(base, { withLock: sharedLock });
    const note = await a.create('x');
    await Promise.all([
      a.save({ ...note, content: '# 更新' }),
      b.updateSettings({ ...DEFAULT_SETTINGS, theme: 'dark' })
    ]);
    const loaded = await a.load();
    expect(loaded.notes[0].title).toBe('更新');
    expect(loaded.settings.theme).toBe('dark');
  });
});
