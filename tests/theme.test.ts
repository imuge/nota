import { expect, it } from 'vitest';
import { effectiveTheme } from '../src/theme';

it('system 跟随 prefers-color-scheme，显式设置优先', () => {
  expect(effectiveTheme('system', true)).toBe('dark');
  expect(effectiveTheme('system', false)).toBe('light');
  expect(effectiveTheme('light', true)).toBe('light');
  expect(effectiveTheme('dark', false)).toBe('dark');
});
