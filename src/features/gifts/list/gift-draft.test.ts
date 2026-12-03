import { describe, expect, it } from 'vitest';
import {
  amountText,
  draftFromGift,
  EMPTY_GIFT_DRAFT,
  giftBody,
  giftValueText,
  isGiftDraftDirty,
  parseAmount,
  validateGiftDraft,
  type GiftDraft,
} from './gift-draft';

const item = (over: Partial<GiftDraft> = {}): GiftDraft => ({
  ...EMPTY_GIFT_DRAFT,
  title: 'Jogo de panelas',
  amount: '450',
  ...over,
});
const fund = (suggestions: string[], over: Partial<GiftDraft> = {}): GiftDraft => ({
  ...EMPTY_GIFT_DRAFT,
  kind: 'fund',
  title: 'Lua de mel em Lisboa',
  suggestions,
  ...over,
});

describe('valor digitado em reais (Lista de presentes RN01)', () => {
  it.each([
    ['450', 45000],
    ['450,5', 45050],
    ['450,50', 45050],
    ['1.234,56', 123456],
    ['20.000', 2000000],
    ['R$ 100', 10000],
    [' 1 ', 100],
    ['0,99', 99],
  ])('%s vale %i centavos', (text, cents) => {
    expect(parseAmount({ text })).toEqual({ kind: 'ok', cents });
  });

  it.each(['', '   ', 'R$'])('"%s" é vazio', (text) => {
    expect(parseAmount({ text })).toEqual({ kind: 'empty' });
  });

  it.each(['abc', '12,345', '1.5', '1.2345', '12.34.56', '-5', '1,5,2', '1e3', ',50', '1234.567'])(
    '"%s" não é um valor',
    (text) => {
      expect(parseAmount({ text })).toEqual({ kind: 'invalid' });
    },
  );

  it('mostra os centavos só quando existem', () => {
    expect(amountText({ cents: 45000 })).toBe('450');
    expect(amountText({ cents: 45050 })).toBe('450,50');
    expect(amountText({ cents: 105 })).toBe('1,05');
  });
});

describe('validação do presente (RN01)', () => {
  it('um item válido não tem erro, e R$ 1 e R$ 20.000 valem', () => {
    expect(validateGiftDraft({ draft: item() })).toEqual({});
    expect(validateGiftDraft({ draft: item({ amount: '1' }) })).toEqual({});
    expect(validateGiftDraft({ draft: item({ amount: '20.000' }) })).toEqual({});
  });

  it('título: obrigatório e até 80 caracteres', () => {
    expect(validateGiftDraft({ draft: item({ title: '  ' }) }).title).toBe('titleMissing');
    expect(validateGiftDraft({ draft: item({ title: 'a'.repeat(80) }) })).toEqual({});
    expect(validateGiftDraft({ draft: item({ title: 'a'.repeat(81) }) }).title).toBe(
      'titleTooLong',
    );
  });

  it('descrição: até 500 caracteres', () => {
    expect(validateGiftDraft({ draft: item({ description: 'a'.repeat(500) }) })).toEqual({});
    expect(validateGiftDraft({ draft: item({ description: 'a'.repeat(501) }) }).description).toBe(
      'descriptionTooLong',
    );
  });

  it('item: valor vazio, abaixo de R$ 1 e acima de R$ 20.000', () => {
    expect(validateGiftDraft({ draft: item({ amount: '' }) }).amount).toBe('amountMissing');
    expect(validateGiftDraft({ draft: item({ amount: '0,99' }) }).amount).toBe('amountRange');
    expect(validateGiftDraft({ draft: item({ amount: '20.000,01' }) }).amount).toBe('amountRange');
    expect(validateGiftDraft({ draft: item({ amount: 'abc' }) }).amount).toBe('amountRange');
  });

  it('o item não olha as sugestões, e a cota não olha o valor do item', () => {
    expect(validateGiftDraft({ draft: item({ suggestions: ['abc', 'abc'] }) })).toEqual({});
    expect(validateGiftDraft({ draft: fund(['100'], { amount: 'abc' }) })).toEqual({});
  });

  it('cota: sem valor sugerido, repetido, fora da faixa e com cinco', () => {
    expect(validateGiftDraft({ draft: fund(['', ' ']) }).suggestions).toBe('suggestionMissing');
    expect(validateGiftDraft({ draft: fund(['100', '100,00']) })['suggestion.1']).toBe(
      'suggestionDuplicate',
    );
    expect(validateGiftDraft({ draft: fund(['100', '0,5', '20.001']) })).toMatchObject({
      'suggestion.1': 'amountRange',
      'suggestion.2': 'amountRange',
    });
    expect(validateGiftDraft({ draft: fund(['1', '2', '3', '4', '5']) }).suggestions).toBe(
      'suggestionsTooMany',
    );
    expect(validateGiftDraft({ draft: fund(['1', '2', '3', '4']) })).toEqual({});
  });

  it('o campo sugerido vazio entre os preenchidos é ignorado, e o erro cai no índice certo', () => {
    expect(validateGiftDraft({ draft: fund(['100', '', 'x']) })).toEqual({
      'suggestion.2': 'amountRange',
    });
  });
});

describe('corpo do pedido (RN01)', () => {
  it('item: o valor em centavos, a descrição vazia vira nula e as sugestões vão nulas', () => {
    expect(giftBody({ draft: item({ description: '  ' }) })).toEqual({
      kind: 'item',
      title: 'Jogo de panelas',
      description: null,
      imageId: null,
      amountCents: 45000,
      suggestedAmountsCents: null,
    });
  });

  it('cota: as sugestões em ordem crescente, sem os campos vazios, e o valor do item nulo', () => {
    const body = giftBody({
      draft: fund(['500', '', '100', '200,50'], {
        amount: '999',
        image: { id: 'img-1', url: 'u', thumbUrl: 't' },
        description: ' Dois ',
      }),
    });
    expect(body).toEqual({
      kind: 'fund',
      title: 'Lua de mel em Lisboa',
      description: 'Dois',
      imageId: 'img-1',
      amountCents: null,
      suggestedAmountsCents: [10000, 20050, 50000],
    });
  });
});

describe('rascunho de um presente que existe', () => {
  const base = {
    id: 'g1',
    title: 'Cafeteira',
    description: null,
    image: null,
    closedAt: null,
    position: 1,
    hasDeclarations: false,
  };

  it('item e cota voltam ao texto em reais', () => {
    expect(
      draftFromGift({
        gift: { ...base, kind: 'item', amountCents: 45050, suggestedAmountsCents: null },
      }),
    ).toMatchObject({ kind: 'item', amount: '450,50', suggestions: [''], description: '' });
    expect(
      draftFromGift({
        gift: {
          ...base,
          kind: 'fund',
          amountCents: null,
          suggestedAmountsCents: [10000, 50000],
          image: { id: 'i', url: 'u', thumbUrl: 't', width: 1, height: 1 },
        },
      }),
    ).toMatchObject({
      kind: 'fund',
      amount: '',
      suggestions: ['100', '500'],
      image: { id: 'i', url: 'u', thumbUrl: 't' },
    });
  });

  it('só há mudança quando algo mudou de verdade', () => {
    const original = item();
    expect(isGiftDraftDirty({ draft: { ...original, title: ' Jogo de panelas ' }, original })).toBe(
      false,
    );
    expect(isGiftDraftDirty({ draft: { ...original, suggestions: ['', ''] }, original })).toBe(
      false,
    );
    expect(isGiftDraftDirty({ draft: { ...original, amount: '451' }, original })).toBe(true);
  });
});

/** O dinheiro leva um espaço sem quebra depois do "R$" (src/shared/money.ts). */
const plain = (text: string) => text.replaceAll('\u00a0', ' ');
const valueOf = (gift: Parameters<typeof giftValueText>[0]['gift']) =>
  plain(giftValueText({ gift, other: 'outro valor' }));

describe('valor no cartão (G3 RN04; decisões 396 e 398)', () => {
  it('o item mostra o valor; a cota, as sugestões e "outro valor"', () => {
    expect(valueOf({ kind: 'item', amountCents: 45000, suggestedAmountsCents: null })).toBe(
      'R$ 450',
    );
    expect(valueOf({ kind: 'item', amountCents: 45050, suggestedAmountsCents: null })).toBe(
      'R$ 450,50',
    );
    expect(
      valueOf({ kind: 'fund', amountCents: null, suggestedAmountsCents: [10000, 20000, 50000] }),
    ).toBe('R$ 100 · R$ 200 · R$ 500 · outro valor');
  });
});
