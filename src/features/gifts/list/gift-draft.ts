import type {
  CreateGiftBody,
  GiftResponse,
  SiteImageRefResponse,
  UpdateGiftBody,
} from '../../../shared/api/generated/model';
import { formatRulePrice } from '../../../shared/money';

/** Os limites do presente (Lista de presentes RN01 e RN03). */
export const GIFT_TITLE_MAX = 80;
export const GIFT_DESCRIPTION_MAX = 500;
export const GIFT_SUGGESTIONS_MAX = 4;
export const GIFT_MIN_CENTS = 100;
export const GIFT_MAX_CENTS = 2_000_000;

export type GiftKind = 'item' | 'fund';
export type GiftImage = Pick<SiteImageRefResponse, 'id' | 'url' | 'thumbUrl'> | null;

/** O que o formulário guarda: os valores ficam como o texto digitado, em reais. */
export interface GiftDraft {
  kind: GiftKind;
  title: string;
  description: string;
  image: GiftImage;
  amount: string;
  /** Sempre `GIFT_SUGGESTIONS_MAX` ou menos campos; os vazios são ignorados ao salvar. */
  suggestions: string[];
}

export const EMPTY_GIFT_DRAFT: GiftDraft = {
  kind: 'item',
  title: '',
  description: '',
  image: null,
  amount: '',
  suggestions: [''],
};

export type GiftFieldError =
  | 'titleMissing'
  | 'titleTooLong'
  | 'descriptionTooLong'
  | 'amountMissing'
  | 'amountRange'
  | 'suggestionMissing'
  | 'suggestionDuplicate'
  | 'suggestionsTooMany';

/** Erros por campo: `title`, `description`, `amount`, `suggestions` e `suggestion.<índice>`. */
export type GiftErrors = Record<string, GiftFieldError>;

export type ParsedAmount = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'ok'; cents: number };

/**
 * Lê um valor digitado em reais ("450", "450,50", "1.234,56", "R$ 20.000"): vírgula é o
 * decimal, e o ponto só separa milhar ("1.234"). Mais de duas casas, letras ou sinal não valem.
 */
export function parseAmount({ text }: { text: string }): ParsedAmount {
  const cleaned = text.replace(/R\$/gi, '').replace(/\s/g, '');
  if (cleaned === '') return { kind: 'empty' };
  if (!/^\d[\d.]*(,\d{0,2})?$/.test(cleaned)) return { kind: 'invalid' };
  const [whole = '', cents = ''] = cleaned.split(',');
  const dotGroups = whole.split('.');
  // O ponto só vale como milhar: "1.234" e "20.000"; "1.5" ou "1.2345" não são valores.
  if (dotGroups.length > 1) {
    const [first = '', ...rest] = dotGroups;
    if (first.length > 3 || !rest.every((group) => group.length === 3)) return { kind: 'invalid' };
  }
  const total = Number(whole.replaceAll('.', '')) * 100 + Number(cents.padEnd(2, '0'));
  return Number.isSafeInteger(total) ? { kind: 'ok', cents: total } : { kind: 'invalid' };
}

/** O valor em centavos como o campo mostra ao editar: "450" ou "450,50". */
export function amountText({ cents }: { cents: number }): string {
  const reais = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(reais) : `${reais},${String(rest).padStart(2, '0')}`;
}

function amountError({ text }: { text: string }): GiftFieldError | null {
  const parsed = parseAmount({ text });
  if (parsed.kind === 'empty') return 'amountMissing';
  if (parsed.kind === 'invalid') return 'amountRange';
  return parsed.cents < GIFT_MIN_CENTS || parsed.cents > GIFT_MAX_CENTS ? 'amountRange' : null;
}

/** Os valores sugeridos preenchidos, na ordem em que estão nos campos. */
function filledSuggestions({ draft }: { draft: GiftDraft }) {
  return draft.suggestions
    .map((text, index) => ({ text, index }))
    .filter((entry) => entry.text.trim() !== '');
}

/** Confere o rascunho antes de enviar (RN01); o servidor confere de novo. */
export function validateGiftDraft({ draft }: { draft: GiftDraft }): GiftErrors {
  const errors: GiftErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = 'titleMissing';
  else if (title.length > GIFT_TITLE_MAX) errors.title = 'titleTooLong';
  if (draft.description.trim().length > GIFT_DESCRIPTION_MAX) {
    errors.description = 'descriptionTooLong';
  }

  if (draft.kind === 'item') {
    const failure = amountError({ text: draft.amount });
    if (failure) errors.amount = failure;
    return errors;
  }

  const filled = filledSuggestions({ draft });
  if (filled.length === 0) {
    errors.suggestions = 'suggestionMissing';
    return errors;
  }
  if (filled.length > GIFT_SUGGESTIONS_MAX) errors.suggestions = 'suggestionsTooMany';
  const seen = new Set<number>();
  for (const { text, index } of filled) {
    const failure = amountError({ text });
    if (failure) {
      errors[`suggestion.${index}`] = failure;
      continue;
    }
    const parsed = parseAmount({ text });
    if (parsed.kind !== 'ok') continue;
    if (seen.has(parsed.cents)) errors[`suggestion.${index}`] = 'suggestionDuplicate';
    seen.add(parsed.cents);
  }
  return errors;
}

function centsOf({ text }: { text: string }): number {
  const parsed = parseAmount({ text });
  return parsed.kind === 'ok' ? parsed.cents : 0;
}

type GiftFields = Pick<
  CreateGiftBody,
  'kind' | 'title' | 'description' | 'imageId' | 'amountCents' | 'suggestedAmountsCents'
>;

/**
 * O corpo do POST e do PATCH: só os campos do tipo escolhido (o outro vai nulo, e o servidor
 * anula os do tipo antigo), as sugestões em ordem crescente e sem os campos vazios (RN01).
 */
export function giftBody({ draft }: { draft: GiftDraft }): GiftFields {
  const description = draft.description.trim();
  return {
    kind: draft.kind,
    title: draft.title.trim(),
    description: description === '' ? null : description,
    imageId: draft.image?.id ?? null,
    amountCents: draft.kind === 'item' ? centsOf({ text: draft.amount }) : null,
    suggestedAmountsCents:
      draft.kind === 'fund'
        ? filledSuggestions({ draft })
            .map(({ text }) => centsOf({ text }))
            .sort((a, b) => a - b)
        : null,
  };
}

export const giftCreateBody = ({ draft }: { draft: GiftDraft }): CreateGiftBody =>
  giftBody({ draft });
export const giftUpdateBody = ({ draft }: { draft: GiftDraft }): UpdateGiftBody =>
  giftBody({ draft });

/** O rascunho de um presente que já existe, para a edição (o tipo antigo guarda o que tem). */
export function draftFromGift({ gift }: { gift: GiftResponse }): GiftDraft {
  return {
    kind: gift.kind,
    title: gift.title,
    description: gift.description ?? '',
    image: gift.image && {
      id: gift.image.id,
      url: gift.image.url,
      thumbUrl: gift.image.thumbUrl,
    },
    amount: gift.amountCents === null ? '' : amountText({ cents: gift.amountCents }),
    suggestions:
      gift.suggestedAmountsCents && gift.suggestedAmountsCents.length > 0
        ? gift.suggestedAmountsCents.map((cents) => amountText({ cents }))
        : [''],
  };
}

/** Compara o que o formulário tem com o que foi salvo (para o aviso de sair com mudança). */
export function isGiftDraftDirty({
  draft,
  original,
}: {
  draft: GiftDraft;
  original: GiftDraft;
}): boolean {
  return JSON.stringify(giftSnapshot(draft)) !== JSON.stringify(giftSnapshot(original));
}

function giftSnapshot(draft: GiftDraft) {
  return {
    ...draft,
    title: draft.title.trim(),
    description: draft.description.trim(),
    image: draft.image?.id ?? null,
    suggestions: draft.suggestions.filter((text) => text.trim() !== ''),
  };
}

/** O valor do cartão: o do item, ou as sugestões da cota no formato do site (G3 RN04). */
export function giftValueText({
  gift,
  other,
}: {
  gift: Pick<GiftResponse, 'kind' | 'amountCents' | 'suggestedAmountsCents'>;
  /** O texto de "outro valor", que fecha as sugestões da cota. */
  other: string;
}): string {
  if (gift.kind === 'item') {
    return gift.amountCents === null ? '' : formatRulePrice({ cents: gift.amountCents });
  }
  return [
    ...(gift.suggestedAmountsCents ?? []).map((cents) => formatRulePrice({ cents })),
    other,
  ].join(' · ');
}
