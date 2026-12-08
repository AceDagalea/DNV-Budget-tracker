import { formatEuro, formatEuroShort, parseAmount, centsToInput } from '../money';

describe('parseAmount', () => {
  it.each([
    ['45', 4500],
    ['45.5', 4550],
    ['45,50', 4550],
    ['€ 1200', 120000],
    ['1,234', 123400],
    ['1.234', 123400],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['12.345.678', 1234567800],
    ['0.99', 99],
  ])('%s -> %i cents', (input, cents) => {
    expect(parseAmount(input)).toBe(cents);
  });

  it.each(['', 'abc', '-5', '1.2.3,4.5', '4.555,1,2', '12.3456'])('rejects %p', (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});

describe('formatEuro', () => {
  it('formats with thousands separators and cents', () => {
    expect(formatEuro(123456)).toBe('€1,234.56');
    expect(formatEuro(5)).toBe('€0.05');
    expect(formatEuro(0)).toBe('€0.00');
    expect(formatEuro(-50000)).toBe('-€500.00');
  });
});

describe('centsToInput', () => {
  it('round-trips through parseAmount', () => {
    for (const c of [0, 1, 99, 4550, 123456]) expect(parseAmount(centsToInput(c))).toBe(c);
  });
});

describe('formatEuroShort', () => {
  it('rounds to whole euros and shortens thousands', () => {
    expect(formatEuroShort(42049)).toBe('€420');
    expect(formatEuroShort(123456)).toBe('€1.2k');
    expect(formatEuroShort(100000)).toBe('€1k');
    expect(formatEuroShort(1534000)).toBe('€15k');
    expect(formatEuroShort(-8000)).toBe('-€80');
    expect(formatEuroShort(0)).toBe('€0');
  });
});
