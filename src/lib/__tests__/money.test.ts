import { centsToInput, centsToKeypad, formatEuro, formatEuroShort, keypadDisplay, parseAmount } from '../money';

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
  it('always uses the Spanish format, with a non-breaking space before €', () => {
    expect(formatEuro(123456)).toBe('1.234,56\u00A0€');
    expect(formatEuro(128456)).toBe('1.284,56\u00A0€');
    expect(formatEuro(123456789)).toBe('1.234.567,89\u00A0€');
    expect(formatEuro(5)).toBe('0,05\u00A0€');
    expect(formatEuro(0)).toBe('0,00\u00A0€');
    expect(formatEuro(-50000)).toBe('-500,00\u00A0€');
  });
});

describe('centsToInput', () => {
  it('round-trips through parseAmount', () => {
    for (const c of [0, 1, 99, 4550, 123456]) expect(parseAmount(centsToInput(c))).toBe(c);
  });
});

describe('formatEuroShort', () => {
  it('rounds to whole euros and shortens thousands', () => {
    expect(formatEuroShort(42049)).toBe('420\u00A0€');
    expect(formatEuroShort(123456)).toBe('1,2k\u00A0€');
    expect(formatEuroShort(100000)).toBe('1k\u00A0€');
    expect(formatEuroShort(1534000)).toBe('15k\u00A0€');
    expect(formatEuroShort(-8000)).toBe('-80\u00A0€');
    expect(formatEuroShort(0)).toBe('0\u00A0€');
  });
});

describe('centsToKeypad', () => {
  it('keeps both cent digits so €86.40 edits as 86,40', () => {
    expect(centsToKeypad(8640)).toBe('86,40');
    expect(centsToKeypad(8605)).toBe('86,05');
    expect(centsToKeypad(8600)).toBe('86');
    expect(centsToKeypad(5)).toBe('0,05');
  });
  it('round-trips through parseAmount', () => {
    for (const c of [1, 99, 100, 8640, 123450, 99999999]) expect(parseAmount(centsToKeypad(c))).toBe(c);
  });
});

describe('keypadDisplay', () => {
  it('groups thousands with dots and keeps what was typed after the comma', () => {
    expect(keypadDisplay('')).toBe('0');
    expect(keypadDisplay('86,40')).toBe('86,40');
    expect(keypadDisplay('1234')).toBe('1.234');
    expect(keypadDisplay('1234,')).toBe('1.234,');
    expect(keypadDisplay('1234567,5')).toBe('1.234.567,5');
  });
});
