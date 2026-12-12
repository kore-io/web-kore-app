import type { TFunction } from 'i18next';
import type { DataSubjectRequestResponse } from '../../../shared/api/generated/model';
import { numericDate } from '../../../shared/date-texts';
import { fullDay, NO_DATA } from '../wedding/wedding-texts';

const HOLD_LIST = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

/** A situação da fila; a espera diz o que segura a exclusão, pelo nome curto de cada trava. */
export function stateText({
  request,
  t,
}: {
  request: Pick<DataSubjectRequestResponse, 'state' | 'holds'>;
  t: TFunction<'admin'>;
}): string {
  if (request.state !== 'waiting_hold') return t(`dataRequests.state.${request.state}`);
  // A trava acabou de cair e a rotina ainda não rodou: sem o que aguardar para nomear.
  if (request.holds.length === 0) return t('dataRequests.state.accessEnded');
  const names = [...new Set(request.holds.map((hold) => t(`dataRequests.holds.${hold.kind}`)))];
  return t('dataRequests.state.waiting_hold', { holds: HOLD_LIST.format(names) });
}

/** O dia informado pelo Admin vale sobre o do pedido (RN19). */
export const receivedDay = (
  request: Pick<DataSubjectRequestResponse, 'receivedAt' | 'requestedAt'>,
) => (request.receivedAt ? numericDate(request.receivedAt) : fullDay(request.requestedAt));

export const respondByDay = (respondBy: string | null) =>
  respondBy ? numericDate(respondBy) : NO_DATA;
