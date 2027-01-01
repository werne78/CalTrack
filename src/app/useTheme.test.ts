import { afterEach, describe, expect, it } from 'vitest';
import {
  applyThemeToDocument,
  getStoredTheme,
  resolveIsDark,
  THEME_STORAGE_KEY,
} from './useTheme';

describe('useTheme helpers', () => {
  afterEach(() => {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.classList.remove('dark');
  });

  it('defaults to system preference when nothing is stored', () => {
    expect(getStoredTheme()).toBe('system');
  });

  it('resolves dark mode cleanly for system, light, and dark', () => {
    expect(resolveIsDark('dark', false)).toBe(true);
    expect(resolveIsDark('light', true)).toBe(false);
    expect(resolveIsDark('system', true)).toBe(true);
    expect(resolveIsDark('system', false)).toBe(false);
  });

  it('toggles dark class on documentElement', () => {
    applyThemeToDocument(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    applyThemeToDocument(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
