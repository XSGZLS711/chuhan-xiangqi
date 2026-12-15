export const THEMES = ['wood', 'jade', 'ink'] as const;
export type BoardTheme = (typeof THEMES)[number];
const KEY = 'chuhan-board-theme';
export function boardTheme(): BoardTheme {
  try {
    const saved = window.localStorage.getItem(KEY);
    return THEMES.find((theme) => theme === saved) ?? 'wood';
  } catch {
    return 'wood';
  }
}
export function applyBoardTheme(theme = boardTheme(), save = false) {
  document.documentElement.dataset.boardTheme = theme;
  if (save) {
    try {
      window.localStorage.setItem(KEY, theme);
    } catch {
      return false;
    }
  }
  return true;
}
