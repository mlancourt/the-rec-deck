import { describe, expect, it } from 'vitest';
import { addDays, centralStamp, centralToday } from './dates';

describe('centralToday', () => {
  it('turns the day at Central midnight on both sides of the spring change (CST → CDT, 2026-03-08)', () => {
    expect(centralToday(new Date('2026-03-08T05:59:59Z'))).toBe('2026-03-07'); // 23:59:59 CST
    expect(centralToday(new Date('2026-03-08T06:00:00Z'))).toBe('2026-03-08'); // 00:00 CST
    expect(centralToday(new Date('2026-03-08T08:30:00Z'))).toBe('2026-03-08'); // 03:30 CDT, just after the jump
    expect(centralToday(new Date('2026-03-09T04:59:59Z'))).toBe('2026-03-08'); // 23:59:59 CDT
    expect(centralToday(new Date('2026-03-09T05:00:00Z'))).toBe('2026-03-09'); // 00:00 CDT
  });

  it('turns the day at Central midnight on both sides of the fall change (CDT → CST, 2026-11-01)', () => {
    expect(centralToday(new Date('2026-11-01T04:59:59Z'))).toBe('2026-10-31'); // 23:59:59 CDT
    expect(centralToday(new Date('2026-11-01T05:00:00Z'))).toBe('2026-11-01'); // 00:00 CDT
    expect(centralToday(new Date('2026-11-01T07:30:00Z'))).toBe('2026-11-01'); // 01:30 CST, the repeated hour
    expect(centralToday(new Date('2026-11-02T05:59:59Z'))).toBe('2026-11-01'); // 23:59:59 CST
    expect(centralToday(new Date('2026-11-02T06:00:00Z'))).toBe('2026-11-02'); // 00:00 CST
  });
});

describe('addDays', () => {
  it('crosses a month', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-05-01', -1)).toBe('2026-04-30');
  });
  it('crosses a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
  it('handles a leap day and a non-leap February', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
});

describe('centralStamp', () => {
  it('returns a string that is not a timestamp verbatim', () => {
    expect(centralStamp('not a time')).toBe('not a time');
    expect(centralStamp('')).toBe('');
  });
  it('formats an ISO instant as the Central date and clock', () => {
    expect(centralStamp('2026-10-13T19:05:00Z')).toMatch(/^2026-10-13 2:05\sPM CT$/);
  });
});
