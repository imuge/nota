export function createFocusController(editorRoot: HTMLElement): {
  setFocus(enabled: boolean): void;
  setTypewriter(enabled: boolean): void;
  destroy(): void;
} {
  let focusEnabled = false;
  let typewriterEnabled = false;
  let currentBlock: HTMLElement | null = null;
  let rafId = 0;

  const getReset = (): HTMLElement | null =>
    editorRoot.querySelector<HTMLElement>('.vditor-ir .vditor-reset');

  const getIr = (): HTMLElement | null =>
    editorRoot.querySelector<HTMLElement>('.vditor-ir');

  const clearCurrent = (): void => {
    currentBlock?.classList.remove('nota-focus-current');
    currentBlock = null;
  };

  const findBlock = (reset: HTMLElement): HTMLElement | null => {
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    if (!anchor || !reset.contains(anchor)) return null;
    const nodeElement =
      anchor.nodeType === Node.ELEMENT_NODE
        ? (anchor as Element)
        : anchor.parentElement;
    if (!nodeElement || nodeElement === reset) return null;
    let block: HTMLElement | null =
      nodeElement instanceof HTMLElement ? nodeElement : null;
    while (block && block.parentElement !== reset) {
      block = block.parentElement;
    }
    return block;
  };

  const updateFocus = (): void => {
    if (!focusEnabled) return;
    const reset = getReset();
    if (!reset) return;
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    if (!anchor || !reset.contains(anchor)) return;
    const block = findBlock(reset);
    if (!block) {
      clearCurrent();
      return;
    }
    if (block !== currentBlock) {
      clearCurrent();
      currentBlock = block;
      block.classList.add('nota-focus-current');
    }
  };

  const onSelectionChange = (): void => {
    if (focusEnabled) updateFocus();
  };

  const scrollToCaret = (): void => {
    if (!typewriterEnabled) return;
    const reset = getReset();
    if (!reset) return;
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    if (!anchor || !reset.contains(anchor)) return;
    const block = findBlock(reset);
    if (!block) return;

    const blockRect = block.getBoundingClientRect();
    const scrollerRect = reset.getBoundingClientRect();
    const desiredCenter = scrollerRect.top + scrollerRect.height * 0.4;
    const height = blockRect.height || 28;
    const currentCenter = blockRect.top + height / 2;
    const delta = currentCenter - desiredCenter;
    if (Math.abs(delta) < 1) return;
    const reduce = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    reset.scrollBy({
      top: delta,
      behavior: reduce ? 'auto' : 'smooth'
    });
  };

  const scheduleTypewriter = (): void => {
    if (!typewriterEnabled || rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      scrollToCaret();
    });
  };

  const onInput = (event: Event): void => {
    if (!typewriterEnabled) return;
    const target = event.target as Element | null;
    if (!target?.closest('.vditor-ir')) return;
    scheduleTypewriter();
  };

  document.addEventListener('selectionchange', onSelectionChange);
  editorRoot.addEventListener('input', onInput, true);

  return {
    setFocus(enabled: boolean) {
      focusEnabled = enabled;
      const ir = getIr();
      if (ir) ir.classList.toggle('nota-focus', enabled);
      if (enabled) {
        updateFocus();
      } else {
        clearCurrent();
      }
    },
    setTypewriter(enabled: boolean) {
      typewriterEnabled = enabled;
      const ir = getIr();
      if (ir) ir.classList.toggle('nota-typewriter', enabled);
      if (!enabled && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    destroy() {
      document.removeEventListener('selectionchange', onSelectionChange);
      editorRoot.removeEventListener('input', onInput, true);
      if (rafId) window.cancelAnimationFrame(rafId);
      clearCurrent();
      const ir = getIr();
      ir?.classList.remove('nota-focus');
      ir?.classList.remove('nota-typewriter');
    }
  };
}
