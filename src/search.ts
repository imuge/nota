import type { NoteMeta } from './types';

export function filterNotes(notes: NoteMeta[], query: string): NoteMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return notes;
  return notes.filter(
    (note) =>
      note.title.toLowerCase().includes(q) ||
      note.searchText.toLowerCase().includes(q)
  );
}
