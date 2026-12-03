import { describe, expect, it } from 'vitest';
import { fakeScoreboard } from '../../tools/fake-scoreboard';

describe('mock scoreboard', () => {
  it('shows the shipped cartridges, not the deleted coin-flip', () => {
    const ids = fakeScoreboard('2026-01-15').games.map((g) => g.id);
    expect(ids).toContain('chess');
    expect(ids).toContain('klondike');
    expect(ids).not.toContain('coin-flip');
  });
});
