import { SCAN_MODEL, ScanError } from '../../scan/common';
import { linesTotal, parseReceiptJson, receiptFromMessage, receiptRequest } from '../receipt';

const good = {
  is_receipt: true,
  shop: 'Mercadona',
  date: '2026-11-27',
  total_cents: 2345,
  items: [
    { name: 'Leche entera', amount_cents: 435 },
    { name: 'Pan', amount_cents: 1950 },
    { name: 'Descuento', amount_cents: -40 },
  ],
};

describe('parseReceiptJson', () => {
  it('turns the model JSON into a receipt', () => {
    expect(parseReceiptJson(JSON.stringify(good))).toEqual({
      shop: 'Mercadona',
      date: '2026-11-27',
      total: 2345,
      lines: [
        { name: 'Leche entera', amount: 435 },
        { name: 'Pan', amount: 1950 },
        { name: 'Descuento', amount: -40 },
      ],
    });
  });

  it('drops a date that is not a real day', () => {
    expect(parseReceiptJson(JSON.stringify({ ...good, date: '2026-02-30' })).date).toBeUndefined();
    expect(parseReceiptJson(JSON.stringify({ ...good, date: '' })).date).toBeUndefined();
  });

  it('falls back to the sum of the lines when the total is missing', () => {
    expect(parseReceiptJson(JSON.stringify({ ...good, total_cents: 0 })).total).toBe(2345);
  });

  it('says so when the photo is not a receipt', () => {
    expect(() => parseReceiptJson(JSON.stringify({ ...good, is_receipt: false }))).toThrow(ScanError);
  });

  it('rejects broken JSON and empty results', () => {
    expect(() => parseReceiptJson('not json')).toThrow(ScanError);
    expect(() => parseReceiptJson(JSON.stringify({ ...good, total_cents: 0, items: [] }))).toThrow(ScanError);
  });
});

describe('receiptFromMessage', () => {
  it('reads the text block', () => {
    const r = receiptFromMessage({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(good), citations: null }] });
    expect(r.shop).toBe('Mercadona');
  });
  it('treats a refusal as unreadable', () => {
    expect(() => receiptFromMessage({ stop_reason: 'refusal', content: [] })).toThrow(ScanError);
  });
});

it('builds one image request with structured output', () => {
  const req = receiptRequest({ base64: 'abc', mediaType: 'image/jpeg' });
  expect(req.model).toBe(SCAN_MODEL);
  expect(req.output_config?.format?.type).toBe('json_schema');
  const content = req.messages[0].content as { type: string }[];
  expect(content[0].type).toBe('image');
});

it('adds up lines', () => {
  expect(linesTotal([{ amount: 100 }, { amount: -30 }])).toBe(70);
});
