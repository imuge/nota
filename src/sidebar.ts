import { ui } from './i18n';
import type { NoteMeta } from './types';

export interface SidebarOptions {
  onSelect(id: string): void;
  onCreate(): void;
  onDelete(id: string): void;
  onSearch(query: string): void;
}

function relativeTime(timestamp: number, now = Date.now()): string {
  const diff = Math.max(0, now - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;
  return new Date(timestamp).toLocaleDateString('zh-CN', {
    month: 'numeric',
    day: 'numeric'
  });
}

export class Sidebar {
  private readonly list: HTMLUListElement;
  private readonly search: HTMLInputElement;
  private readonly empty: HTMLDivElement;
  private readonly newButton: HTMLButtonElement;
  private query = '';
  private timer: number | undefined;

  constructor(
    private readonly root: HTMLElement,
    private readonly opts: SidebarOptions
  ) {
    root.innerHTML = `
      <div class="sidebar-inner">
        <div class="sidebar-header">
          <span class="brand">${ui.appName}</span>
          <button type="button" class="icon-btn new-note" aria-label="${ui.newNote}" title="${ui.newNote}">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke-linecap="round"/>
            </svg>
          </button>
        </div>
        <div class="search-wrap">
          <input class="search-input" type="search" placeholder="${ui.searchPlaceholder}" aria-label="${ui.searchPlaceholder}" />
        </div>
        <nav class="note-nav" aria-label="笔记列表">
          <ul class="note-list"></ul>
          <div class="sidebar-empty" hidden></div>
        </nav>
      </div>
    `;

    this.list = root.querySelector<HTMLUListElement>('.note-list')!;
    this.search = root.querySelector<HTMLInputElement>('.search-input')!;
    this.empty = root.querySelector<HTMLDivElement>('.sidebar-empty')!;
    this.newButton = root.querySelector<HTMLButtonElement>('.new-note')!;

    this.newButton.addEventListener('click', () => this.opts.onCreate());
    this.search.addEventListener('input', () => {
      this.query = this.search.value;
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        this.opts.onSearch(this.query.trim());
      }, 150);
    });

    this.list.addEventListener('click', (event) => {
      const target = event.target as Element | null;
      const deleteButton = target?.closest<HTMLButtonElement>('[data-delete]');
      if (deleteButton) {
        event.stopPropagation();
        this.opts.onDelete(deleteButton.dataset.delete!);
        return;
      }
      const selectButton = target?.closest<HTMLButtonElement>('[data-select]');
      if (selectButton) {
        this.opts.onSelect(selectButton.dataset.select!);
      }
    });

    this.empty.addEventListener('click', (event) => {
      const target = event.target as Element | null;
      if (target?.closest('[data-create-first]')) this.opts.onCreate();
    });
  }

  render(notes: NoteMeta[], activeId: string | null): void {
    this.list.replaceChildren();
    const query = this.query.trim();

    for (const note of notes) {
      const li = document.createElement('li');
      li.className = `note-item${note.id === activeId ? ' is-active' : ''}`;

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'note-main';
      main.dataset.select = note.id;
      if (note.id === activeId) main.setAttribute('aria-current', 'true');

      const title = document.createElement('span');
      title.className = 'note-title';
      title.textContent = note.title || ui.untitled;

      const time = document.createElement('span');
      time.className = 'note-time';
      time.textContent = relativeTime(note.updatedAt);

      main.append(title, time);

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'note-delete';
      del.dataset.delete = note.id;
      del.setAttribute('aria-label', `${ui.delete} ${note.title || ui.untitled}`);
      del.title = ui.delete;
      del.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.6 8.5h6.8l.6-8.5M6.5 7v4M9.5 7v4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

      li.append(main, del);
      this.list.appendChild(li);
    }

    const hasNotes = notes.length > 0;
    this.list.hidden = !hasNotes;
    this.empty.hidden = hasNotes;
    if (!hasNotes) {
      this.empty.replaceChildren();
      if (query) {
        this.empty.textContent = ui.noMatches;
      } else {
        const text = document.createElement('p');
        text.textContent = ui.noNotes;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-primary';
        button.dataset.createFirst = 'true';
        button.textContent = ui.createFirst;
        this.empty.append(text, button);
      }
    }
  }

  setCollapsed(collapsed: boolean): void {
    this.root.classList.toggle('is-collapsed', collapsed);
    this.root.inert = collapsed;
  }

  destroy(): void {
    window.clearTimeout(this.timer);
    this.root.replaceChildren();
  }
}
