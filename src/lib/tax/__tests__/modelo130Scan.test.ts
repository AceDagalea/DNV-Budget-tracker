import { ScanError } from '../../scan/common';
import { requestFor } from '../../scan/requests';
import { SAMPLE_MODELO130, checkBoxes, filedFromBoxes, modelo130FromJson, modelo130FromMessage } from '../modelo130Scan';

const raw = {
  is_modelo130: true,
  year: 2026,
  quarter: 2,
  complementaria: false,
  box01: 1800000, box02: 375000, box03: 1425000, box04: 285000, box05: 130000, box06: 0, box07: 155000,
  box12: 155000, box13: 0, box14: 155000, box15: 0, box16: 0, box17: 155000, box18: 0, box19: 155000,
};

describe('Modelo 130 scan', () => {
  it('reads the boxes', () => {
    const f = modelo130FromJson(raw);
    expect(f).toEqual(SAMPLE_MODELO130);
    expect(checkBoxes(f.boxes)).toEqual([]);
  });

  it('flags boxes that do not add up', () => {
    const f = modelo130FromJson({ ...raw, box03: 1400000, box19: 100 });
    expect(checkBoxes(f.boxes)).toEqual(['Box 03 should be 01 − 02.', 'Box 19 should be 17 − 18.']);
  });

  it('accepts negative results', () => {
    const f = modelo130FromJson({ ...raw, box04: 0, box07: -130000, box12: 0, box14: 0, box17: 0, box19: 0 });
    expect(f.boxes['07']).toBe(-130000);
    expect(checkBoxes(f.boxes)).toEqual([]);
  });

  it('leaves an unreadable quarter or year empty', () => {
    const f = modelo130FromJson({ ...raw, quarter: 0, year: 0 });
    expect(f.quarter).toBeNull();
    expect(f.year).toBe(0);
  });

  it('rejects other documents and empty reads', () => {
    expect(() => modelo130FromJson({ ...raw, is_modelo130: false })).toThrow(ScanError);
    const empty = Object.fromEntries(Object.keys(raw).map((k) => [k, k.startsWith('box') ? 0 : (raw as Record<string, unknown>)[k]]));
    expect(() => modelo130FromJson(empty)).toThrow(ScanError);
    expect(() => modelo130FromMessage({ stop_reason: 'refusal', content: [] })).toThrow(ScanError);
  });

  it('keeps what the tracker needs', () => {
    expect(filedFromBoxes(SAMPLE_MODELO130.boxes)).toEqual({
      box01: 1800000, box02: 375000, box06: 0, box07: 155000, box15: 0, box16: 0, box19: 155000,
    });
  });

  it('sends a PDF as a document block', () => {
    const req = requestFor('modelo130', { base64: 'abc', mediaType: 'application/pdf' });
    const content = req.messages[0].content as { type: string }[];
    expect(content[0].type).toBe('document');
    expect(requestFor('receipt', { base64: 'abc', mediaType: 'image/jpeg' }).messages[0].content).toHaveLength(2);
  });
});
