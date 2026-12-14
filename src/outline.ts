import { stripFencedCode } from './title';

export interface Heading {
  level: number;
  text: string;
  line: number;
}

export function extractHeadings(markdown: string): Heading[] {
  const headings: Heading[] = [];
  stripFencedCode(markdown)
    .split('\n')
    .forEach((line, index) => {
      const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (match) {
        headings.push({
          level: match[1].length,
          text: match[2].trim(),
          line: index
        });
      }
    });
  return headings;
}

export function mountOutline(
  container: HTMLElement,
  onSelect: (heading: Heading) => void
): { render(headings: Heading[]): void; destroy(): void } {
  const list = document.createElement('ul');
  list.className = 'outline-list';
  list.setAttribute('aria-label', '大纲');
  container.replaceChildren(list);

  let current: Heading[] = [];

  list.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    const button = target?.closest<HTMLButtonElement>('[data-index]');
    if (!button) return;
    const heading = current[Number(button.dataset.index)];
    if (heading) onSelect(heading);
  });

  return {
    render(headings: Heading[]) {
      current = headings;
      list.replaceChildren();
      container.hidden = headings.length === 0;
      headings.forEach((heading, index) => {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'outline-item';
        button.dataset.index = String(index);
        button.dataset.line = String(heading.line);
        button.dataset.level = String(heading.level);
        button.style.paddingLeft = `${8 + (heading.level - 1) * 12}px`;
        button.textContent = heading.text;
        button.title = heading.text;
        li.appendChild(button);
        list.appendChild(li);
      });
    },
    destroy() {
      container.replaceChildren();
      container.hidden = true;
    }
  };
}
