import { deriveTitle, stripFencedCode, toSearchText } from './title';
import {
  DEFAULT_SETTINGS,
  META_KEY,
  NOTE_PREFIX,
  noteKey,
  type NoteMeta,
  type NoteRecord,
  type Settings
} from './types';

export * from './types';

export interface StorageArea {
  get(keys: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export type LockFn = <T>(task: () => Promise<T>) => Promise<T>;

export class RevConflictError extends Error {
  constructor(public readonly storedRev: number) {
    super(`Revision conflict: stored rev is ${storedRev}`);
    this.name = 'RevConflictError';
  }
}

export class UnsupportedSchemaError extends Error {
  constructor(version: unknown) {
    super(`Unsupported schema version: ${String(version)}`);
    this.name = 'UnsupportedSchemaError';
  }
}

interface Meta {
  schemaVersion: 1;
  noteIndex: NoteMeta[];
  settings: Settings;
}

function mergeSettings(partial: Partial<Settings> | undefined): Settings {
  return { ...DEFAULT_SETTINGS, ...(partial ?? {}) };
}

function toMeta(note: NoteRecord, title?: string): NoteMeta {
  return {
    id: note.id,
    title: title ?? deriveTitle(note.content),
    updatedAt: note.updatedAt,
    searchText: toSearchText(note.content)
  };
}

function upsertMeta(index: NoteMeta[], entry: NoteMeta): NoteMeta[] {
  return [entry, ...index.filter((item) => item.id !== entry.id)];
}

function isValidMeta(value: unknown): value is NoteMeta {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.title === 'string' &&
    typeof entry.updatedAt === 'number' &&
    typeof entry.searchText === 'string'
  );
}

function createSerialLock(): LockFn {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}

export class NoteStore {
  private readonly lock: LockFn;

  constructor(
    private readonly area: StorageArea,
    options: { withLock?: LockFn } = {}
  ) {
    this.lock = options.withLock ?? createSerialLock();
  }

  load(): Promise<{ notes: NoteMeta[]; settings: Settings }> {
    return this.lock(async () => {
      const meta = await this.readMeta();
      const notes = [...meta.noteIndex].sort((a, b) => b.updatedAt - a.updatedAt);
      return { notes, settings: mergeSettings(meta.settings) };
    });
  }

  async loadNote(id: string): Promise<NoteRecord | null> {
    const key = noteKey(id);
    const raw = (await this.area.get(key))[key];
    if (!raw || typeof raw !== 'object') return null;
    const record = raw as NoteRecord;
    if (typeof record.content !== 'string') return null;
    return record;
  }

  create(content = ''): Promise<NoteRecord> {
    return this.lock(() => this.writeNew(content));
  }

  save(note: NoteRecord): Promise<NoteRecord> {
    return this.lock(async () => {
      const stored = await this.loadNote(note.id);
      if (stored && stored.rev !== note.rev) {
        throw new RevConflictError(stored.rev);
      }
      const next: NoteRecord = {
        ...note,
        rev: note.rev + 1,
        updatedAt: Date.now()
      };
      const meta = await this.readMeta();
      meta.noteIndex = upsertMeta(meta.noteIndex, toMeta(next));
      await this.area.set({ [META_KEY]: meta });
      try {
        await this.area.set({ [noteKey(note.id)]: next });
      } catch (error) {
        if (!stored) {
          meta.noteIndex = meta.noteIndex.filter((item) => item.id !== note.id);
          try {
            await this.area.set({ [META_KEY]: meta });
          } catch {
            // Best-effort cleanup; index rebuild will remove remaining ghost entries.
          }
        }
        throw error;
      }
      return next;
    });
  }

  delete(id: string): Promise<void> {
    return this.lock(async () => {
      await this.area.remove(noteKey(id));
      const meta = await this.readMeta();
      meta.noteIndex = meta.noteIndex.filter((item) => item.id !== id);
      await this.area.set({ [META_KEY]: meta });
    });
  }

  updateSettings(settings: Settings): Promise<void> {
    return this.lock(async () => {
      const meta = await this.readMeta();
      meta.settings = mergeSettings(settings);
      await this.area.set({ [META_KEY]: meta });
    });
  }

  importFiles(
    files: Array<{ name: string; text: string }>
  ): Promise<NoteRecord[]> {
    return this.lock(async () => {
      const created: NoteRecord[] = [];
      for (const file of files) {
        const hasH1 = /^#\s+(.+?)\s*#*\s*$/m.test(stripFencedCode(file.text));
        const fallback = file.name.replace(/\.[^.]+$/, '') || '未命名';
        const title = hasH1 ? deriveTitle(file.text) : fallback;
        created.push(await this.writeNew(file.text, title));
      }
      return created;
    });
  }

  private async writeNew(content: string, title?: string): Promise<NoteRecord> {
    const now = Date.now();
    const note: NoteRecord = {
      id: crypto.randomUUID(),
      content,
      createdAt: now,
      updatedAt: now,
      rev: 1
    };
    const meta = await this.readMeta();
    meta.noteIndex = upsertMeta(meta.noteIndex, toMeta(note, title));
    await this.area.set({ [META_KEY]: meta });
    try {
      await this.area.set({ [noteKey(note.id)]: note });
    } catch (error) {
      meta.noteIndex = meta.noteIndex.filter((item) => item.id !== note.id);
      try {
        await this.area.set({ [META_KEY]: meta });
      } catch {
        // Best-effort cleanup; index rebuild will remove remaining ghost entries.
      }
      throw error;
    }
    return note;
  }

  private async readMeta(): Promise<Meta> {
    const raw = (await this.area.get(META_KEY))[META_KEY];
    if (raw === undefined || raw === null) {
      return this.rebuildIndex();
    }
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      return this.rebuildIndex();
    }
    const meta = raw as Partial<Meta>;
    if (typeof meta.schemaVersion === 'number' && meta.schemaVersion !== 1) {
      throw new UnsupportedSchemaError(meta.schemaVersion);
    }
    if (meta.schemaVersion !== 1) {
      return this.rebuildIndex(meta.settings);
    }
    if (
      !Array.isArray(meta.noteIndex) ||
      !meta.noteIndex.every(isValidMeta)
    ) {
      return this.rebuildIndex(meta.settings);
    }
    return {
      schemaVersion: 1,
      noteIndex: meta.noteIndex,
      settings: mergeSettings(meta.settings)
    };
  }

  private async rebuildIndex(settings?: Partial<Settings>): Promise<Meta> {
    const all = await this.area.get(null);
    const noteIndex: NoteMeta[] = [];
    for (const [key, value] of Object.entries(all)) {
      if (!key.startsWith(NOTE_PREFIX) || !value || typeof value !== 'object') continue;
      const record = value as NoteRecord;
      if (typeof record.content !== 'string') continue;
      noteIndex.push(toMeta(record));
    }
    noteIndex.sort((a, b) => b.updatedAt - a.updatedAt);
    const meta: Meta = {
      schemaVersion: 1,
      noteIndex,
      settings: mergeSettings(settings)
    };
    await this.area.set({ [META_KEY]: meta });
    return meta;
  }
}
