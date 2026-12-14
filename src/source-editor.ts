import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, highlightActiveLine, keymap } from '@codemirror/view';
import type { EffectiveTheme } from './theme';

export interface SourceController {
  getValue(): string;
  setValue(value: string): void;
  focus(): void;
  setTheme(theme: EffectiveTheme): void;
  scrollToLine(line0: number): void;
  destroy(): void;
}

function makeTheme(theme: EffectiveTheme) {
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: 'var(--bg)',
        color: 'var(--text)'
      },
      '&.cm-focused': { outline: 'none' },
      '.cm-scroller': {
        fontFamily: 'var(--font-mono)',
        fontSize: '15px',
        lineHeight: '1.75',
        overflow: 'auto'
      },
      '.cm-content': {
        maxWidth: '720px',
        margin: '0 auto',
        padding: '28px 24px 96px',
        caretColor: 'var(--accent)'
      },
      '.cm-activeLine': {
        backgroundColor: 'color-mix(in srgb, var(--accent) 7%, transparent)'
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: 'var(--accent)'
      },
      '.cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: 'color-mix(in srgb, var(--accent) 25%, transparent)'
      }
    },
    { dark: theme === 'dark' }
  );
}

export function createSourceEditor(
  parent: HTMLElement,
  opts: {
    value: string;
    theme: EffectiveTheme;
    onChange: () => void;
  }
): SourceController {
  const container = document.createElement('div');
  container.className = 'source-editor';
  parent.appendChild(container);

  const themeCompartment = new Compartment();
  let suppress = false;
  let currentTheme: EffectiveTheme = opts.theme;

  const makeExtensions = () => [
    markdown(),
    EditorView.lineWrapping,
    highlightActiveLine(),
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged && !suppress) opts.onChange();
    }),
    themeCompartment.of(makeTheme(currentTheme))
  ];

  const state = EditorState.create({
    doc: opts.value,
    extensions: makeExtensions()
  });

  const view = new EditorView({ state, parent: container });

  return {
    getValue: () => view.state.doc.toString(),
    setValue(value: string) {
      suppress = true;
      view.setState(
        EditorState.create({ doc: value, extensions: makeExtensions() })
      );
      suppress = false;
    },
    focus() {
      view.focus();
    },
    setTheme(theme: EffectiveTheme) {
      currentTheme = theme;
      view.dispatch({ effects: themeCompartment.reconfigure(makeTheme(theme)) });
    },
    scrollToLine(line0: number) {
      const lineNumber = Math.min(
        Math.max(line0 + 1, 1),
        view.state.doc.lines
      );
      const line = view.state.doc.line(lineNumber);
      view.dispatch({
        selection: { anchor: line.from },
        effects: EditorView.scrollIntoView(line.from, { y: 'center' })
      });
      view.focus();
    },
    destroy() {
      view.destroy();
      container.remove();
    }
  };
}
