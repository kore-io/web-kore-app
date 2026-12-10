import type {
  EventDayWindowResponse,
  MeEventStaffAccessResponse,
} from '../../../shared/api/generated/model';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export interface PartitionedEventStaffAccesses {
  open: MeEventStaffAccessResponse[];
  upcoming: MeEventStaffAccessResponse[];
  suspended: MeEventStaffAccessResponse[];
}

/** Separa os acessos de equipe do `/v1/me` por estado, preservando a ordem da API. */
export function partitionEventStaffAccesses({
  accesses,
}: {
  accesses: readonly MeEventStaffAccessResponse[] | undefined;
}): PartitionedEventStaffAccesses {
  const open: MeEventStaffAccessResponse[] = [];
  const upcoming: MeEventStaffAccessResponse[] = [];
  const suspended: MeEventStaffAccessResponse[] = [];
  for (const access of accesses ?? []) {
    if (access.state === 'open') open.push(access);
    else if (access.state === 'upcoming') upcoming.push(access);
    else if (access.state === 'suspended') suspended.push(access);
  }
  return { open, upcoming, suspended };
}

/** Nome do casal em frase ("Ana & Marcos" → "Ana e Marcos"; Voz, Nome do casal). */
export function coupleSentenceName({ names }: { names: string }): string {
  return names.replace(/\s+&\s+/g, ' e ');
}

export type RelativeEventDay = 'tomorrow' | 'today' | 'yesterday';

/**
 * Selo relativo da janela do evento em Meus casamentos (RN15; Pena 88; decisão 410(2)):
 * `window.start` é a véspera às 00:00 no fuso do casamento e `window.end` é o dia seguinte às
 * 12:00 no mesmo fuso. Assim, `[0h, 24h)` = Amanhã (véspera), `[24h, 48h)` = Hoje (dia do
 * casamento) e `[48h, 60h)` = Ontem (manhã seguinte).
 */
export function relativeEventDayLabel({
  window,
  now = new Date(),
}: {
  window: EventDayWindowResponse;
  now?: Date;
}): RelativeEventDay {
  const elapsedMs = now.getTime() - new Date(window.start).getTime();
  if (elapsedMs < DAY_MS) return 'tomorrow';
  if (elapsedMs < 2 * DAY_MS) return 'today';
  return 'yesterday';
}

export type EventStaffSwitchAction = 'switch_profile' | 'switch_wedding' | null;

/**
 * Ação de volta na Topbar mínima da equipe (Pena 2026-12-10 #9; decisão 460):
 * - quem tem outro perfil: "Trocar de perfil" (mesmo com mais de um casamento aberto);
 * - quem é só equipe com > 1 casamento aberto: "Trocar de casamento";
 * - quem é só equipe com 1 casamento aberto: nenhuma ação de troca.
 */
export function eventStaffTopbarSwitchAction({
  profileCount,
  openCount,
}: {
  profileCount: number;
  openCount: number;
}): EventStaffSwitchAction {
  if (profileCount > 0) return 'switch_profile';
  if (openCount > 1) return 'switch_wedding';
  return null;
}
