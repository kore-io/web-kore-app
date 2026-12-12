import type { TFunction } from 'i18next';
import type {
  AdminLogActorResponse,
  AdminWeddingLogEntryResponseActorKind,
} from '../../../shared/api/generated/model';
import { shownName } from '../../../shared/deleted-account';

/**
 * Quem agiu num registro do Log (Backoffice - acesso RN11; decisões 320, 337 e 338(8)): o nome
 * e o papel do `actor`; sem ele, pelo `actorKind`: o sistema é "Kore" (Automático), o
 * convidado é "Convidado" (Site do casal) e a pessoa sem nome, um traço.
 */
export function logActor({
  actor,
  actorKind,
  t,
}: {
  actor: AdminLogActorResponse | null;
  actorKind: AdminWeddingLogEntryResponseActorKind;
  t: TFunction<'admin'>;
}): { name: string | null; role: string | null } {
  if (actor) {
    return { name: shownName(actor), role: actor.role ? t(`log.roles.${actor.role}`) : null };
  }
  if (actorKind === 'system') return { name: t('log.system.name'), role: t('log.system.role') };
  if (actorKind === 'party') return { name: t('log.party.name'), role: t('log.party.role') };
  return { name: null, role: null };
}
