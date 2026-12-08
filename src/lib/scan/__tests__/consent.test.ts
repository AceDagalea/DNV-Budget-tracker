import { ES_PRIVACY } from '../../../i18n/es-privacy';
import { deletionMailto } from '../../deletionRequest';
import { CONSENT_VERSION, consentValid } from '../consent';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() }));

describe('AI reading consent', () => {
  it('counts only a stored yes for the current consent text', () => {
    expect(consentValid(null)).toBe(false);
    expect(consentValid('not json')).toBe(false);
    expect(consentValid(JSON.stringify({ version: CONSENT_VERSION, at: '2026-12-08T10:00:00Z' }))).toBe(true);
    // Asked again after the consent text changes.
    expect(consentValid(JSON.stringify({ version: CONSENT_VERSION, at: '2026-12-08T10:00:00Z' }), CONSENT_VERSION + 1)).toBe(false);
    expect(consentValid(JSON.stringify({ version: CONSENT_VERSION }))).toBe(false);
  });

  it('has Spanish for every consent sentence', () => {
    // Kept in step with src/features/AiConsent.tsx (that file needs React Native to import).
    for (const s of [
      'Allow AI reading?',
      'Allow and continue',
      'Not now',
      'Allow AI reading',
      'AI reading consent withdrawn',
      'AI reading needs your OK first. Turn it on in Settings › Scanning.',
    ])
      expect(ES_PRIVACY[s]).toBeTruthy();
    expect(Object.keys(ES_PRIVACY).filter((k) => k.startsWith('To read it with AI'))).toHaveLength(1);
  });
});

describe('account deletion request email', () => {
  it('fills in the subject and body in the page language', () => {
    const es = deletionMailto('privacidad@example.org', 'es');
    expect(es.startsWith('mailto:privacidad@example.org?subject=Eliminar%20mi%20cuenta')).toBe(true);
    expect(decodeURIComponent(es)).toContain('Email de la cuenta:');
    expect(decodeURIComponent(deletionMailto('a@b.c', 'en'))).toContain('Delete my Cuenta account');
  });
});
