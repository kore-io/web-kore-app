import { eventStaffWeddingPath, paths } from '../../app/paths';
import type { MeEventStaffAccessResponse } from '../../shared/api/generated/model';

/** De que tela da equipe do evento a pessoa veio: a de um casamento ou a `/equipe`. */
export type AccountOrigin = { staffWeddingId: string } | { staffHome: true };

/** O Voltar da `/conta`: a tela de origem; sem ela, a Seleção de perfil (502(2)). */
export function accountBackPath({
  state,
  accesses = [],
}: {
  state: unknown;
  accesses?: MeEventStaffAccessResponse[] | undefined;
}): string {
  const origin = (state ?? {}) as { staffWeddingId?: string; staffHome?: boolean };
  if (origin.staffHome) return paths.eventStaffHome;
  const wedding = accesses.find((access) => access.weddingId === origin.staffWeddingId);
  return wedding ? eventStaffWeddingPath({ weddingId: wedding.weddingId }) : paths.profiles;
}
