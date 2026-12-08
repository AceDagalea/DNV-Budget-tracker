import { ES } from '../es';
import { setLanguage, tr } from '../index';

describe('Spanish', () => {
  afterEach(() => setLanguage('en'));
  it('translates and fills placeholders', () => {
    setLanguage('es');
    expect(tr('Settings')).toBe('Ajustes');
    expect(tr('Due {date}', { date: '20/01' })).toBe('Vence el 20/01');
    expect(tr('Not in the dictionary')).toBe('Not in the dictionary');
  });
  it('keeps every placeholder of the English text', () => {
    for (const [en, es] of Object.entries(ES)) {
      const want = (en.match(/\{\w+\}/g) ?? []).sort();
      expect([en, (es.match(/\{\w+\}/g) ?? []).sort()]).toEqual([en, want]);
    }
  });
});
