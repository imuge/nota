import { describe, expect, it } from 'vitest';
import { filterNotes } from '../src/search';
import type { NoteMeta } from '../src/types';

const notes: NoteMeta[] = [
  { id: 'a', title: 'Alpha 计划', updatedAt: 2, searchText: 'alpha 正文内容' },
  { id: 'b', title: 'Beta', updatedAt: 1, searchText: 'beta 里有 计划 二字' }
];

describe('filterNotes', () => {
  it('标题命中', () => {
    expect(filterNotes(notes, 'alpha').map((n) => n.id)).toEqual(['a']);
  });
  it('正文命中', () => {
    expect(filterNotes(notes, '计划').map((n) => n.id)).toEqual(['a', 'b']);
  });
  it('无结果', () => {
    expect(filterNotes(notes, '不存在')).toEqual([]);
  });
  it('空查询返回全部', () => {
    expect(filterNotes(notes, '   ')).toEqual(notes);
  });
});
