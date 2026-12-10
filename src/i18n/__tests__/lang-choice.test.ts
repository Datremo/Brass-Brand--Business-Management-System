import { describe, expect, it } from 'vitest';
import { readAccountLang, reconcile, type LangChoice } from '../lang-choice';

const ME = 'me@example.com';
const FRIEND = 'friend@example.com';
const local = (lang: 'mr' | 'en', at: number, by = ''): LangChoice => ({ lang, at, by });

describe('language choice follows the person', () => {
  it('never chosen + nothing on the account: leave the Marathi default alone', () => {
    expect(reconcile(local('mr', 0), null, ME)).toEqual({ kind: 'none' });
  });

  it('picked on the sign-in screen, then signed in: saved to that account', () => {
    expect(reconcile(local('en', 100), null, ME)).toEqual({ kind: 'push', choice: local('en', 100, ME) });
    expect(reconcile(local('en', 100), { lang: 'mr', at: 50 }, ME)).toEqual({ kind: 'push', choice: local('en', 100, ME) });
  });

  it('changed later on another phone: this device follows the account', () => {
    expect(reconcile(local('en', 100, ME), { lang: 'mr', at: 200 }, ME)).toEqual({ kind: 'adopt', choice: local('mr', 200, ME) });
  });

  it('new phone / cleared browser: the account brings the language back', () => {
    expect(reconcile(local('mr', 0), { lang: 'en', at: 100 }, ME)).toEqual({ kind: 'adopt', choice: local('en', 100, ME) });
  });

  it('in step: nothing to do (no save loop)', () => {
    expect(reconcile(local('en', 100, ME), { lang: 'en', at: 100 }, ME)).toEqual({ kind: 'none' });
  });

  it("shared phone: one admin's choice is never saved onto another admin's account", () => {
    // Friend signs in after I picked English; their account has no choice yet → nothing saved for them.
    expect(reconcile(local('en', 100, ME), null, FRIEND)).toEqual({ kind: 'none' });
    // Their account says Marathi (even an older choice) → they see Marathi.
    expect(reconcile(local('en', 100, ME), { lang: 'mr', at: 10 }, FRIEND)).toEqual({ kind: 'adopt', choice: local('mr', 10, FRIEND) });
  });

  it('reads only valid account values', () => {
    expect(readAccountLang({ lang: 'en', lang_at: 5 })).toEqual({ lang: 'en', at: 5 });
    expect(readAccountLang({ lang: 'en' })).toEqual({ lang: 'en', at: 0 });
    expect(readAccountLang({ lang: 'fr', lang_at: 5 })).toBeNull();
    expect(readAccountLang(undefined)).toBeNull();
  });
});
