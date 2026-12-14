import { describe, expect, it } from 'vitest';
import { extractHeadings } from '../src/outline';

describe('extractHeadings', () => {
  it('提取层级、文本和 0 起始行号，忽略代码块与无空格井号', () => {
    const md = '# 一\n## 二\n```\n# 代码\n```\n### 三 #\n#标签';
    expect(extractHeadings(md)).toEqual([
      { level: 1, text: '一', line: 0 },
      { level: 2, text: '二', line: 1 },
      { level: 3, text: '三', line: 5 }
    ]);
  });
});
