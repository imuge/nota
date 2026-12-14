import { ui } from './i18n';

export function confirmDialog(opts: {
  title: string;
  body: string;
  confirmText: string;
  danger?: boolean;
  cancelText?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'nota-dialog';
    const titleId = `nota-dialog-title-${Date.now()}`;
    dialog.setAttribute('aria-labelledby', titleId);

    const title = document.createElement('h2');
    title.id = titleId;
    title.textContent = opts.title;

    const body = document.createElement('p');
    body.textContent = opts.body;

    const actions = document.createElement('div');
    actions.className = 'dialog-actions';

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = opts.cancelText ?? ui.cancel;

    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = `btn ${opts.danger ? 'btn-danger' : 'btn-primary'}`;
    confirm.textContent = opts.confirmText;

    actions.append(cancel, confirm);
    dialog.append(title, body, actions);

    let settled = false;
    function close(value: boolean): void {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(value);
    }

    cancel.addEventListener('click', () => close(false));
    confirm.addEventListener('click', () => close(true));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      close(false);
    });

    document.body.appendChild(dialog);
    dialog.showModal();
    confirm.focus();
  });
}

let toastEl: HTMLDivElement | null = null;
let toastTimer: number | undefined;

export function showToast(message: string): void {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'nota-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl?.classList.remove('is-visible');
  }, 3000);
}
