import { describe, expect, it } from 'vitest';
import { enterOffset } from '../PageTransition';

describe('screen direction', () => {
  it('does not move on first load', () => expect(enterOffset(null, '/', true)).toBe(0));
  it('follows the tab order', () => {
    expect(enterOffset('/', '/payments', false)).toBeGreaterThan(0);
    expect(enterOffset('/stats', '/attendance', false)).toBeLessThan(0);
  });
  it('comes from the right going deeper, from the left coming back', () => {
    expect(enterOffset('/', '/gigs/1', false)).toBeGreaterThan(0);
    expect(enterOffset('/gigs/1', '/', true)).toBeLessThan(0);
    expect(enterOffset('/settings/users', '/settings', false)).toBeLessThan(0);
    expect(enterOffset('/settings', '/settings/users', false)).toBeGreaterThan(0);
  });
});
