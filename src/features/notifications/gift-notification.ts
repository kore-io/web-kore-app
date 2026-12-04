import type { GiftEntryResponse } from '../../shared/api/generated/model';

function isGiftEntry(entry: unknown): entry is GiftEntryResponse {
  if (typeof entry !== 'object' || entry === null) return false;
  const value = entry as Partial<Record<keyof GiftEntryResponse, unknown>>;
  return (
    typeof value.declaredGiftId === 'string' &&
    typeof value.amountCents === 'number' &&
    typeof value.giftTitle === 'string' &&
    typeof value.at === 'string'
  );
}

/**
 * Os avisos de um item `gift`, do mais antigo para o mais novo (Presentes informados RN10), ou
 * nulo quando não dá para desenhá-lo. Com um aviso só, ele precisa vir; agrupado, o título
 * leva a contagem total, e os avisos podem ter saído todos do teto de 50 (decisão 422(1)).
 */
export function giftEntries({
  payload,
  count,
}: {
  payload: readonly unknown[];
  count: number;
}): GiftEntryResponse[] | null {
  if (!payload.every(isGiftEntry)) return null;
  if (count < 1 || (count === 1 && payload.length === 0)) return null;
  return payload.filter(isGiftEntry);
}
