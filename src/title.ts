const FENCE = /^\s*(```+|~~~+)/;

export function stripFencedCode(markdown: string): string {
  let inFence = false;
  let fenceChar = '';
  return markdown
    .split('\n')
    .map((line) => {
      const match = line.match(FENCE);
      if (match) {
        const ch = match[1][0];
        if (!inFence) {
          inFence = true;
          fenceChar = ch;
        } else if (ch === fenceChar) {
          inFence = false;
        }
        return ' '.repeat(line.length);
      }
      return inFence ? ' '.repeat(line.length) : line;
    })
    .join('\n');
}

function stripInline(line: string): string {
  return line
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s*>\s?/, '')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/, '')
    .replace(/^\[[ xX]\]\s*/, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|\s)[*_](\S[^*_]*?)[*_](?=\s|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function plainLine(line: string): string {
  return stripInline(line.replace(/\s+#+\s*$/, ''));
}

function hasText(value: string): boolean {
  return /[\p{L}\p{N}]/u.test(value);
}

export function deriveTitle(content: string): string {
  const masked = stripFencedCode(content);
  const h1 = masked.match(/^#\s+(.+?)\s*#*\s*$/m);
  if (h1) {
    const title = plainLine(h1[1]);
    if (hasText(title)) return title;
  }
  for (const line of masked.split('\n')) {
    if (!line.trim()) continue;
    const title = plainLine(line);
    if (hasText(title)) return title;
  }
  return '未命名';
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

export function toSearchText(content: string): string {
  return stripFencedCode(content)
    .replace(/!\[([^\]]*)\]\(data:[^)]*\)/g, '$1')
    .split('\n')
    .map(stripInline)
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2000);
}
