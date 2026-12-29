import { describe, expect, it } from 'vitest';
import { fmt } from './index';

describe('fmt', () => {
  it('interpolates and pluralises', () => {
    expect(fmt('{n} set|{n} sets', { n: 1 })).toBe('1 set');
    expect(fmt('{n} set|{n} sets', { n: 3 })).toBe('3 sets');
    expect(fmt('Hi {name}', { name: 'A' })).toBe('Hi A');
  });
});
