import { ES } from '../es';
import { ES_BUDGETS } from '../es-budgets';
import { ES_FUNDS } from '../es-funds';
import { ES_SYNC } from '../es-sync';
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
    for (const [en, es] of Object.entries({ ...ES, ...ES_SYNC, ...ES_BUDGETS, ...ES_FUNDS })) {
      const want = (en.match(/\{\w+\}/g) ?? []).sort();
      expect([en, (es.match(/\{\w+\}/g) ?? []).sort()]).toEqual([en, want]);
    }
  });
});
