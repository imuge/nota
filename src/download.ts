import { slugify } from './title';

export function exportFilename(title: string, id: string): string {
  const trimmed = title.trim();
  const slug = trimmed && trimmed !== '未命名' ? slugify(trimmed) : '';
  return `${slug || `note-${id.slice(0, 6)}`}.md`;
}

export function downloadMarkdown(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
