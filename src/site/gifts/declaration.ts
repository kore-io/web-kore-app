import type { DeclareGiftBody } from '../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../shared/api/http-client';
import { GIFT_MAX_CENTS, GIFT_MIN_CENTS, parseAmount } from '../../features/gifts/list/gift-draft';
import { rememberedSignerAmong } from '../rsvp/rsvp-form';

export const MESSAGE_MAX = 500;

export interface DeclarationDraft {
  signer: string | null;
  amount: string;
  message: string;
}

export interface DeclarationErrors {
  signer?: 'signerMissing' | 'signerInvalid';
  amount?: 'amountMissing' | 'amountRange';
  message?: 'messageTooLong';
}

export const hasDeclarationErrors = (errors: DeclarationErrors) =>
  Object.values(errors).some(Boolean);

/** O que falta antes do Já fiz o Pix (Presentes informados RN03); a mensagem vai sem as pontas. */
export function checkDeclaration({
  draft,
}: {
  draft: DeclarationDraft;
}): { body: DeclareGiftBody } | { errors: DeclarationErrors } {
  const parsed = parseAmount({ text: draft.amount });
  const message = draft.message.trim();
  const errors: DeclarationErrors = {};
  if (!draft.signer) errors.signer = 'signerMissing';
  if (parsed.kind === 'empty') errors.amount = 'amountMissing';
  else if (
    parsed.kind === 'invalid' ||
    parsed.cents < GIFT_MIN_CENTS ||
    parsed.cents > GIFT_MAX_CENTS
  )
    errors.amount = 'amountRange';
  if (message.length > MESSAGE_MAX) errors.message = 'messageTooLong';
  if (hasDeclarationErrors(errors) || !draft.signer || parsed.kind !== 'ok') return { errors };
  return {
    body: { signedByGuestId: draft.signer, amountCents: parsed.cents, ...(message && { message }) },
  };
}

export type SendError = 'giftLeft' | 'noKey' | 'siteGone' | 'linkInvalid' | 'limit' | 'network';

export type WithdrawError =
  'declarationGone' | 'noKey' | 'siteGone' | 'linkInvalid' | 'rateLimited' | 'network';

/** Os erros do envio e do Desfazer que dizem que a lista ou o site mudaram. */
const SHARED_ERRORS = {
  PIX_KEY_UNAVAILABLE: 'noKey',
  SITE_NOT_FOUND: 'siteGone',
  SITE_EXPIRED: 'siteGone',
  SITE_UNAVAILABLE: 'siteGone',
  PARTY_SESSION_INVALID: 'linkInvalid',
} as const;

const shared = (code: string): 'noKey' | 'siteGone' | 'linkInvalid' | undefined =>
  SHARED_ERRORS[code as keyof typeof SHARED_ERRORS];

/** A recusa do Já fiz o Pix (RN02 a RN04 e RN15): nos campos, ou num aviso no modal. */
export function sendFailure({
  error,
}: {
  error: unknown;
}): { fields: DeclarationErrors } | { notice: SendError } {
  if (error instanceof ApiError && error.status === 400) {
    const fields: DeclarationErrors = {};
    const paths = (error.body as { errors?: { path: string }[] } | undefined)?.errors ?? [];
    for (const { path } of paths) {
      if (path === 'signedByGuestId') fields.signer = 'signerInvalid';
      if (path === 'amountCents') fields.amount = 'amountRange';
      if (path === 'message') fields.message = 'messageTooLong';
    }
    return hasDeclarationErrors(fields) ? { fields } : { notice: 'network' };
  }
  if (error instanceof ApiError && error.status === 429) return { notice: 'limit' };
  const code = apiErrorCode({ error }) ?? '';
  return { notice: code === 'GIFT_NOT_FOUND' ? 'giftLeft' : (shared(code) ?? 'network') };
}

/** A recusa do Desfazer (RN05 e RN15; decisão 431(1) a (3)). */
export function withdrawFailure({ error }: { error: unknown }): WithdrawError {
  if (error instanceof ApiError && error.status === 429) return 'rateLimited';
  const code = apiErrorCode({ error }) ?? '';
  return code === 'DECLARATION_NOT_FOUND' ? 'declarationGone' : (shared(code) ?? 'network');
}

const SIGNER_KEY = 'kore.giftSigner.';

/** Quem assinou da última vez neste aparelho, ou quem respondeu o convite, só para pré-selecionar. */
export function rememberedGiftSigner({ slug, ids }: { slug: string; ids: readonly string[] }) {
  try {
    const own = window.localStorage.getItem(SIGNER_KEY + slug);
    if (own && ids.includes(own)) return own;
  } catch {
    return null;
  }
  return rememberedSignerAmong({ ids });
}

export function rememberGiftSigner({ slug, guestId }: { slug: string; guestId: string }) {
  try {
    window.localStorage.setItem(SIGNER_KEY + slug, guestId);
  } catch {
    // Sem armazenamento, só não pré-seleciona da próxima vez.
  }
}

/** A data do aviso, "27/09", no fuso do casamento (decisões 246 e 431(6)). */
export function declarationDay({ at, timezone }: { at: string; timezone: string }): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: timezone,
  }).format(new Date(at));
}
