export type EditorMode = 'ir' | 'source';
export type ThemeSetting = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemeSetting;
  focusMode: boolean;
  typewriterMode: boolean;
  sidebarCollapsed: boolean;
  outlineOpen: boolean;
  mode: EditorMode;
}

export interface NoteRecord {
  id: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  rev: number;
}

export interface NoteMeta {
  id: string;
  title: string;
  updatedAt: number;
  searchText: string;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  focusMode: false,
  typewriterMode: false,
  sidebarCollapsed: false,
  outlineOpen: false,
  mode: 'ir'
};

export const META_KEY = 'nota:v1:meta';
export const NOTE_PREFIX = 'nota:v1:note:';

export function noteKey(id: string): string {
  return `${NOTE_PREFIX}${id}`;
}
