import { describe, expect, it } from 'vitest';
import { deriveTitle, slugify, toSearchText } from '../src/title';

describe('deriveTitle', () => {
  it('优先取第一个 H1，包括不在首行的 H1', () => {
    expect(deriveTitle('正文\n# 标题\n更多')).toBe('标题');
  });
  it('没有 H1 时取第一个非空非代码行并去掉标记', () => {
    expect(deriveTitle('```\n# 不是标题\n```\n\n**正文** 第一行')).toBe('正文 第一行');
  });
  it('去掉链接与行内标记', () => {
    expect(deriveTitle('**加粗** 与 [链接](https://x.com)')).toBe('加粗 与 链接');
  });
  it('没有内容时回退为未命名', () => {
    expect(deriveTitle('\n\n')).toBe('未命名');
  });
  it('纯符号标题回退未命名', () => {
    expect(deriveTitle('---')).toBe('未命名');
    expect(deriveTitle('***')).toBe('未命名');
    expect(deriveTitle('###')).toBe('未命名');
  });
  it('纯符号行跳过，取后面的有效行', () => {
    expect(deriveTitle('---\n真正标题')).toBe('真正标题');
  });
});

describe('slugify', () => {
  it('英文转小写连字符', () => expect(slugify('Hello World')).toBe('hello-world'));
  it('保留中文', () => expect(slugify('中文 标题')).toBe('中文-标题'));
  it('非法字符折叠为连字符', () => expect(slugify('a/b:c?*')).toBe('a-b-c'));
  it('空标题返回空串', () => expect(slugify('   ')).toBe(''));
});

describe('toSearchText', () => {
  it('去掉代码块、图片地址和标记，保留可见文字', () => {
    const src = '# 标题\n\n```js\nconst x = 1\n```\n\n![图](data:image/png;base64,AAAA) **正文**';
    expect(toSearchText(src)).toBe('标题 图 正文');
  });
  it('截断到 2000 字', () => {
    expect(toSearchText('a'.repeat(2500))).toHaveLength(2000);
  });
});
