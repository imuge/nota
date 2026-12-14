import type VditorType from 'vditor';
import type { EffectiveTheme } from './theme';
import {
  fileToDataUrl,
  ImageTooLargeError,
  UnsupportedImageError
} from './image';
import { showToast } from './dialogs';
import { ui } from './i18n';

export interface EditorController {
  getValue(): string;
  setValue(markdown: string): void;
  focus(): void;
  setTheme(theme: EffectiveTheme): void;
  getIrElement(): HTMLElement | null;
  destroy(): void;
}

type VditorConstructor = typeof VditorType;
let vditorCtor: VditorConstructor | null = null;

async function loadVditor(): Promise<VditorConstructor> {
  if (!vditorCtor) {
    const [module] = await Promise.all([
      import('vditor'),
      import('vditor/dist/index.css')
    ]);
    vditorCtor = module.default;
  }
  return vditorCtor;
}

function loadIconSprite(): Promise<void> {
  if (document.getElementById('vditorIconScript')) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('vditor/dist/js/icons/ant.js');
    script.id = 'vditorIconScript';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Vditor 图标资源加载失败'));
    document.head.appendChild(script);
  });
}

let copyHandlerBound = false;
function bindCopyHandler(): void {
  if (copyHandlerBound) return;
  copyHandlerBound = true;
  document.addEventListener('click', (event) => {
    const span = (event.target as Element | null)?.closest<HTMLElement>(
      '.vditor-copy span'
    );
    if (!span) return;
    event.stopPropagation();
    const textarea = span.previousElementSibling as HTMLTextAreaElement | null;
    if (!textarea) return;
    void navigator.clipboard.writeText(textarea.value);
    span.setAttribute('aria-label', '已复制');
    window.setTimeout(() => span.setAttribute('aria-label', '复制'), 1500);
  });
}

function sanitizeLink(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(value, window.location.href);
    if (
      url.protocol === 'http:' ||
      url.protocol === 'https:' ||
      url.protocol === 'mailto:'
    ) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

function openExternalLink(raw: string): void {
  const url = sanitizeLink(raw);
  if (!url) {
    showToast(ui.linkUnsupported);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

function handleVditorLink(element: Element): void {
  const raw =
    element.getAttribute('href') ?? element.textContent ?? '';
  openExternalLink(raw);
}

function fixLinks(root: HTMLElement): void {
  root.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((link) => {
    const safe = sanitizeLink(link.getAttribute('href') ?? '');
    if (!safe) {
      link.removeAttribute('href');
      return;
    }
    link.setAttribute('href', safe);
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  });
}

function runSanitizers(root: HTMLElement): void {
  fixLinks(root);
}

function imageErrorMessage(error: unknown): string {
  return error instanceof ImageTooLargeError
    ? ui.imageTooLarge
    : error instanceof UnsupportedImageError
      ? ui.imageUnsupported
      : ui.imageUnsupported;
}

export async function createEditor(
  parent: HTMLElement,
  opts: {
    value: string;
    theme: EffectiveTheme;
    onInput: () => void;
  }
): Promise<EditorController> {
  const [VditorCtor] = await Promise.all([loadVditor(), loadIconSprite()]);
  bindCopyHandler();

  parent.replaceChildren();
  const host = document.createElement('div');
  host.className = 'vditor-host';
  parent.appendChild(host);

  let suppressInput = false;
  let vditor!: VditorType;
  let lastKnownContent = opts.value;
  let notifyQueued = false;

  const emitIfChanged = (): void => {
    if (suppressInput) return;
    const value = vditor.getValue();
    if (value === lastKnownContent) return;
    lastKnownContent = value;
    opts.onInput();
  };

  const queueNotify = (): void => {
    if (notifyQueued) return;
    notifyQueued = true;
    window.setTimeout(() => {
      notifyQueued = false;
      emitIfChanged();
    }, 0);
  };

  host.addEventListener(
    'input',
    (event) => {
      if (suppressInput) return;
      const target = event.target as Element | null;
      if (!target?.closest('.vditor-ir')) return;
      // Vditor's own input callback is delayed by undoDelay (800ms); mark dirty now.
      opts.onInput();
      queueNotify();
    },
    true
  );

  host.addEventListener(
    'click',
    (event) => {
      const target = event.target as Element | null;
      if (target?.closest('.vditor-toolbar, .vditor-hint, .vditor-panel')) {
        queueNotify();
      }
    },
    true
  );

  host.addEventListener(
    'keydown',
    (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) queueNotify();
    },
    true
  );

  const hasFiles = (event: DragEvent): boolean =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');

  const extractFiles = (dataTransfer: DataTransfer | null): File[] => {
    if (!dataTransfer) return [];
    const files = Array.from(dataTransfer.files ?? []);
    if (files.length > 0) return files;
    return Array.from(dataTransfer.items ?? [])
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null);
  };

  const setDragging = (on: boolean): void => {
    parent.classList.toggle('is-dragging', on);
  };

  const dropRangeAt = (x: number, y: number): Range | null => {
    const reset = host.querySelector<HTMLElement>('.vditor-ir .vditor-reset');
    if (!reset) return null;
    const doc = document as Document & {
      caretRangeFromPoint?: (px: number, py: number) => Range | null;
      caretPositionFromPoint?: (
        px: number,
        py: number
      ) => { offsetNode: Node; offset: number } | null;
    };
    let range: Range | null = null;
    if (typeof doc.caretRangeFromPoint === 'function') {
      range = doc.caretRangeFromPoint(x, y);
    } else if (typeof doc.caretPositionFromPoint === 'function') {
      const position = doc.caretPositionFromPoint(x, y);
      if (position) {
        range = document.createRange();
        range.setStart(position.offsetNode, position.offset);
        range.collapse(true);
      }
    }
    if (range && reset.contains(range.startContainer)) {
      return range.cloneRange();
    }
    return null;
  };

  const insertImagesAt = async (
    files: File[],
    range: Range | null
  ): Promise<void> => {
    const parts: string[] = [];
    let errorMessage: string | null = null;
    for (const file of files) {
      try {
        const dataUrl = await fileToDataUrl(file);
        const alt = file.name.replace(/[[\]\r\n]/g, '');
        parts.push(`![${alt}](${dataUrl})`);
      } catch (error) {
        errorMessage = imageErrorMessage(error);
        break;
      }
    }
    if (errorMessage) showToast(errorMessage);
    if (parts.length === 0) return;
    const reset = host.querySelector<HTMLElement>('.vditor-ir .vditor-reset');
    if (!reset) return;
    reset.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (
      range &&
      range.startContainer.isConnected &&
      reset.contains(range.startContainer)
    ) {
      selection?.removeAllRanges();
      selection?.addRange(range);
    } else if (selection) {
      const end = document.createRange();
      end.selectNodeContents(reset);
      end.collapse(false);
      selection.removeAllRanges();
      selection.addRange(end);
    }
    vditor.insertMD(`${parts.join('\n')}\n`);
    queueNotify();
  };

  const dragController = new AbortController();
  const dragOptions = { capture: true, signal: dragController.signal };

  document.addEventListener(
    'dragenter',
    (event) => {
      const drag = event as DragEvent;
      if (!hasFiles(drag)) return;
      event.preventDefault();
      setDragging(true);
    },
    dragOptions
  );

  document.addEventListener(
    'dragover',
    (event) => {
      const drag = event as DragEvent;
      if (!hasFiles(drag)) return;
      event.preventDefault();
      if (drag.dataTransfer) drag.dataTransfer.dropEffect = 'copy';
      setDragging(true);
    },
    dragOptions
  );

  document.addEventListener(
    'dragleave',
    (event) => {
      const drag = event as DragEvent;
      const related = drag.relatedTarget as Node | null;
      if (!related || !document.documentElement.contains(related)) {
        setDragging(false);
      }
    },
    dragOptions
  );

  document.addEventListener(
    'drop',
    (event) => {
      const drag = event as DragEvent;
      if (!hasFiles(drag)) return;
      event.preventDefault();
      event.stopPropagation();
      setDragging(false);
      const files = extractFiles(drag.dataTransfer);
      if (files.length === 0) return;
      if (host.classList.contains('is-hidden')) {
        showToast(ui.dropImageInIrOnly);
        return;
      }
      const range = dropRangeAt(drag.clientX, drag.clientY);
      void insertImagesAt(files, range);
    },
    dragOptions
  );

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = window.setTimeout(
      () => finish(new Error('编辑器初始化超时')),
      15000
    );

    try {
      vditor = new VditorCtor(host, {
        cdn: chrome.runtime.getURL('vditor'),
        mode: 'ir',
        icon: 'ant',
        theme: opts.theme === 'dark' ? 'dark' : 'classic',
        height: '100%',
        cache: { enable: false },
        toolbar: [
          'headings',
          'bold',
          'italic',
          'strike',
          '|',
          'list',
          'ordered-list',
          'check',
          'quote',
          'code',
          'inline-code',
          '|',
          'link',
          'table',
          'upload',
          '|',
          'undo',
          'redo'
        ],
        preview: {
          math: { engine: 'KaTeX' },
          markdown: { sanitize: true },
          hljs: { style: opts.theme === 'dark' ? 'github-dark' : 'github' }
        },
        link: {
          isOpen: false,
          click: handleVditorLink
        },
        upload: {
          accept: 'image/png,image/jpeg,image/gif,image/webp',
          multiple: true,
          handler: (async (files: File[]) => {
            for (const file of files) {
              try {
                const dataUrl = await fileToDataUrl(file);
                const alt = file.name.replace(/[[\]\r\n]/g, '');
                vditor.insertMD(`![${alt}](${dataUrl})\n`);
              } catch (error) {
                const message = imageErrorMessage(error);
                showToast(message);
                queueNotify();
                return message;
              }
            }
            queueNotify();
            return null;
          }) as unknown as (files: File[]) => Promise<string> | Promise<null>
        },
        after: () => {
          vditor.setTheme(
            opts.theme === 'dark' ? 'dark' : 'classic',
            opts.theme,
            opts.theme === 'dark' ? 'github-dark' : 'github'
          );
          suppressInput = true;
          vditor.setValue(opts.value, true);
          lastKnownContent = vditor.getValue();
          window.requestAnimationFrame(() => {
            suppressInput = false;
          });
          runSanitizers(host);
          finish();
        }
      });
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  });

  const observer = new MutationObserver(() => runSanitizers(host));
  observer.observe(host, { childList: true, subtree: true });

  return {
    getValue: () => vditor.getValue(),
    setValue(markdown: string) {
      suppressInput = true;
      vditor.setValue(markdown, true);
      lastKnownContent = vditor.getValue();
      runSanitizers(host);
      window.requestAnimationFrame(() => {
        suppressInput = false;
      });
    },
    focus() {
      vditor.focus();
      const editable =
        host.querySelector<HTMLElement>('.vditor-ir[contenteditable="true"]') ??
        host.querySelector<HTMLElement>('.vditor-ir .vditor-reset') ??
        host.querySelector<HTMLElement>('.vditor-ir');
      if (!editable) return;
      editable.focus({ preventScroll: true });
      const range = document.createRange();
      range.selectNodeContents(editable);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    },
    setTheme(theme: EffectiveTheme) {
      vditor.setTheme(
        theme === 'dark' ? 'dark' : 'classic',
        theme,
        theme === 'dark' ? 'github-dark' : 'github'
      );
    },
    getIrElement() {
      return host.querySelector<HTMLElement>('.vditor-ir');
    },
    destroy() {
      observer.disconnect();
      dragController.abort();
      setDragging(false);
      vditor.destroy();
      host.remove();
    }
  };
}

