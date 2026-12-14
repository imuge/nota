import { describe, expect, it } from 'vitest';
import { exportFilename } from '../src/download';

describe('exportFilename', () => {
  it('用 slug 标题生成文件名', () => {
    expect(exportFilename('Hello World', 'abcdef123')).toBe('hello-world.md');
  });
  it('空标题或未命名回退 note-<id 前 6 位>.md', () => {
    expect(exportFilename('未命名', 'abcdef123')).toBe('note-abcdef.md');
    expect(exportFilename('', 'abcdef123')).toBe('note-abcdef.md');
  });
  it('中文标题保留中文', () => {
    expect(exportFilename('中文 标题', 'abcdef123')).toBe('中文-标题.md');
  });
});
