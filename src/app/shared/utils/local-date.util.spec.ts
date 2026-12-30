import {
  addLocalYears,
  parseLocalDate,
  toLocalDateString,
  todayLocalDate
} from './local-date.util';

describe('local-date.util', () => {
  it('formats local dates without UTC shifts and guards invalid inputs', () => {
    expect(toLocalDateString(null)).toBe('');
    expect(toLocalDateString(undefined)).toBe('');
    expect(toLocalDateString('  2026-12-30T10:00:00Z ')).toBe('2026-12-30');
    expect(toLocalDateString(new Date('invalid'))).toBe('');
    expect(toLocalDateString(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(toLocalDateString(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('parses YYYY-MM-DD strings as local Date instances and guards invalid inputs', () => {
    expect(parseLocalDate(null)).toBeNull();
    expect(parseLocalDate('   ')).toBeNull();
    expect(parseLocalDate(new Date('invalid'))).toBeNull();

    const valid = new Date(2026, 5, 15);
    expect(parseLocalDate(valid)).toBe(valid);

    const parsed = parseLocalDate('2026-12-25');
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(11);
    expect(parsed?.getDate()).toBe(25);

    expect(parseLocalDate('not-a-date')).toBeNull();
  });

  it('returns local midnight today and adds local years', () => {
    const today = todayLocalDate();
    expect(today.getHours()).toBe(0);
    expect(today.getMinutes()).toBe(0);

    const next = addLocalYears(new Date(2026, 11, 30), 2);
    expect(next.getFullYear()).toBe(2028);
    expect(next.getMonth()).toBe(11);
    expect(next.getDate()).toBe(30);
  });
});
