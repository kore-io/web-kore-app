import { describe, expect, it } from 'vitest';
import { parseCheckInQrToken } from './qr-url';

const VALID_TOKEN = 'AbCdEfGhIjKlMnOpQrSt12';

describe('parseCheckInQrToken (CI RN05; decisões 407(3) e 459(4))', () => {
  it('aceita exatamente https://<SITE_URL>/<slug>/grupo/<22 chars> sem query nem fragmento', () => {
    expect(
      parseCheckInQrToken({
        raw: `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}`,
        siteUrl: 'https://kore.com.br',
        expectedSlug: 'ana-e-marcos',
      }),
    ).toBe(VALID_TOKEN);
  });

  it('recusa http, www., query, fragmento, credenciais, outro host, outro slug e token fora do padrão', () => {
    const siteUrl = 'https://kore.com.br';
    const expectedSlug = 'ana-e-marcos';
    const rejected = [
      `http://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}`,
      `https://www.kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}`,
      `https://evil.example/ana-e-marcos/grupo/${VALID_TOKEN}`,
      `https://user@kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}`,
      `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}?a=1`,
      `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}?`,
      `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}#x`,
      `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}#`,
      `https://kore.com.br/outro-casal/grupo/${VALID_TOKEN}`,
      `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN.slice(0, 21)}`,
      `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}X`,
      `https://kore.com.br/ana-e-marcos/grupo/AbCdEfGhIjKlMnOpQrSt!@`,
      `https://kore.com.br/ana-e-marcos/outro/${VALID_TOKEN}`,
      'nao-e-uma-url',
      '',
    ];

    for (const raw of rejected) {
      expect(parseCheckInQrToken({ raw, siteUrl, expectedSlug }), raw).toBeNull();
    }
  });

  it('recusa quando expectedSlug é null (casamento sem slug)', () => {
    expect(
      parseCheckInQrToken({
        raw: `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}`,
        siteUrl: 'https://kore.com.br',
        expectedSlug: null,
      }),
    ).toBeNull();
  });

  it('permite http apenas em localhost/127.0.0.1 quando configurado no ambiente local', () => {
    expect(
      parseCheckInQrToken({
        raw: `http://localhost:5194/ana-e-marcos/grupo/${VALID_TOKEN}`,
        siteUrl: 'http://localhost:5194',
        expectedSlug: 'ana-e-marcos',
      }),
    ).toBe(VALID_TOKEN);

    expect(
      parseCheckInQrToken({
        raw: `http://localhost:5174/ana-e-marcos/grupo/${VALID_TOKEN}`,
        siteUrl: 'http://localhost:5194',
        expectedSlug: 'ana-e-marcos',
      }),
    ).toBeNull();
  });
});
