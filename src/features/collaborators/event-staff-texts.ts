import type { EventStaffPersonResponse } from '../../shared/api/generated/model';

const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

/**
 * Formata um instante da janela da equipe no fuso do casamento (Voz, Datas e horas; Pena 33,
 * 45 e 50): "13 de nov., às 0h" (com `withAs: true`) ou "13 de nov., 0h" (com `withAs: false`),
 * incluindo o ano apenas quando não é o ano atual no mesmo fuso.
 */
export function formatEventWindowPoint({
  at,
  timezone,
  withAs = false,
  now = new Date(),
}: {
  at: string;
  timezone: string | null | undefined;
  withAs?: boolean;
  now?: Date;
}): string {
  const timeZone = timezone || DEFAULT_TIMEZONE;
  const date = new Date(at);
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const currentYear = new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    year: 'numeric',
  }).format(now);

  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  const monthRaw = parts.find((part) => part.type === 'month')?.value ?? '';
  const month = monthRaw.endsWith('.') ? monthRaw : `${monthRaw}.`;
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const hourRaw = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';

  const datePart =
    year && year !== currentYear ? `${day} de ${month} de ${year}` : `${day} de ${month}`;
  const timePart = minute === '00' ? `${hour}h` : `${hour}h${minute}`;
  return withAs ? `${datePart}, às ${timePart}` : `${datePart}, ${timePart}`;
}

/**
 * Diz se o vínculo indicado (cerimonialista) convidou alguém da equipe com convite ou acesso
 * vigente (EE RN10; Pena 43; decisões 459(6) e 480(5)), comparando pelo id do vínculo
 * (`invitedByMembershipId`, o mesmo `members[].id` do `GET …/memberships`), para acrescentar o
 * aviso de queda conjunta nos Dialogs de Remover / Sair.
 */
export function hasActiveStaffInvitedBy({
  people,
  membershipId,
}: {
  people: readonly EventStaffPersonResponse[] | undefined;
  membershipId: string | null | undefined;
}): boolean {
  if (!membershipId || !people) return false;
  return people.some(
    (person) => person.status !== 'expired' && person.invitedByMembershipId === membershipId,
  );
}
