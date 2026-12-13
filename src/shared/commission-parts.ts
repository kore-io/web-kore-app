import type { CommissionPartsResponse } from './api/generated/model';

/*
 * A comissão em partes (decisões 521, 524 e 526): no cartão parcelado, uma parte por parcela, e
 * a API já as devolve somadas numa linha por pagamento. Aqui, o que cada linha mostra; os textos
 * são os mesmos na tela Comissões e no Admin.
 */

/** `undefined` é a API de antes das partes: a linha fica como a de uma parte só. */
type MaybeParts = CommissionPartsResponse | null | undefined;

/** As partes, só quando a comissão foi mesmo dividida: com uma, a linha não muda. */
export function splitParts(parts: MaybeParts): CommissionPartsResponse | null {
  return parts && parts.total > 1 ? parts : null;
}

/** Uma parcela passou da previsão sem entrar: a tela diz que atrasou, sem data (524(6)). */
export function hasLatePart(parts: MaybeParts): boolean {
  return parts?.late ?? false;
}

/**
 * O selo próprio das partes: "Liberando em partes", quando uma já saiu da espera e ainda falta
 * liberar (526(1)), e "Paga" sem a data, porque as partes podem ter saído em repasses diferentes.
 * Nos outros casos, nulo: vale o selo de sempre.
 */
export function partsBadge({
  status,
  parts,
}: {
  status: string;
  parts: CommissionPartsResponse;
}): 'releasing' | 'paid' | null {
  if (status === 'paid') return 'paid';
  const started = parts.availableCents + parts.inPayoutCents + parts.paidCents > 0;
  return status === 'pending' && started ? 'releasing' : null;
}

export type PartsLine =
  | { key: 'available' | 'inPayout' | 'paid' | 'pending'; cents: number }
  | { key: 'late' }
  | { key: 'next'; at: string }
  | { key: 'progressNone' | 'progressAll' | 'allPaid'; total: number }
  | { key: 'progress'; count: number; total: number };

/** Retida, Bloqueada e Estornada: o que falta está parado, e a linha não promete. */
const STOPPED: readonly string[] = ['held', 'blocked', 'reversed'];

/** As linhas abaixo do selo, na ordem da Pena: o Disponível primeiro, e nada com valor zero. */
export function partsLines({
  status,
  parts,
}: {
  status: string;
  parts: CommissionPartsResponse;
}): PartsLine[] {
  const { total, received } = parts;
  if (status === 'paid') return [{ key: 'allPaid', total }];
  const money = (key: 'available' | 'inPayout' | 'paid' | 'pending', cents: number): PartsLine[] =>
    cents > 0 ? [{ key, cents }] : [];
  const out = [...money('inPayout', parts.inPayoutCents), ...money('paid', parts.paidCents)];
  if (STOPPED.includes(status)) return out;
  return [
    ...money('available', parts.availableCents),
    ...out,
    ...money('pending', parts.pendingCents),
    ...(parts.late ? [{ key: 'late' as const }] : []),
    ...(parts.nextReleaseAt ? [{ key: 'next' as const, at: parts.nextReleaseAt }] : []),
    received === 0
      ? { key: 'progressNone', total }
      : received >= total
        ? { key: 'progressAll', total }
        : { key: 'progress', count: received, total },
  ];
}
