import { describe, expect, it } from 'vitest';
import { formatBest } from './dom';

describe('formatBest', () => {
  it('shows a time-scored best as m:ss', () => {
    expect(formatBest(312, 'time')).toBe('5:12');
    expect(formatBest(65, 'time')).toBe('1:05');
    expect(formatBest(9, 'time')).toBe('0:09');
    expect(formatBest(3725, 'time')).toBe('62:05');
  });
  it('leaves other scorings as the number, and a missing best as a dash', () => {
    expect(formatBest(312, 'moves')).toBe(312);
    expect(formatBest(41, 'score')).toBe(41);
    expect(formatBest(null, 'time')).toBe('—');
  });
});
