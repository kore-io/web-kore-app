import { describe, expect, it } from 'vitest';
import publicSite from '../../shared/i18n/locales/pt-BR/public-site.json';
import { shownName } from './deleted-account';

describe('o texto de conta excluída (Conta RN11)', () => {
  it('sai da marca, e não do nome vazio', () => {
    expect(shownName({ name: '', accountDeleted: false })).toBe('');
    expect(shownName({ name: 'Juliana Prado', accountDeleted: true })).toBe('Conta excluída');
  });

  it('nunca está nos textos do site do convidado', () => {
    expect(JSON.stringify(publicSite)).not.toMatch(/conta exclu[ií]da/i);
  });
});
