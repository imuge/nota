import type { ThemeSetting } from './types';

export type EffectiveTheme = 'light' | 'dark';

export function effectiveTheme(
  setting: ThemeSetting,
  prefersDark: boolean
): EffectiveTheme {
  if (setting === 'system') return prefersDark ? 'dark' : 'light';
  return setting;
}

export function applyTheme(theme: EffectiveTheme): void {
  document.documentElement.dataset.theme = theme;
}

export function initTheme(
  getSetting: () => ThemeSetting,
  onChange?: (theme: EffectiveTheme) => void
): { refresh(): EffectiveTheme; destroy(): void } {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const update = (): EffectiveTheme => {
    const theme = effectiveTheme(getSetting(), media.matches);
    applyTheme(theme);
    onChange?.(theme);
    return theme;
  };
  const listener = () => {
    if (getSetting() === 'system') update();
  };
  media.addEventListener('change', listener);
  update();
  return {
    refresh: update,
    destroy: () => media.removeEventListener('change', listener)
  };
}
