import { describe, expect, it } from 'vitest';
import type { EventStaffPersonResponse } from '../../shared/api/generated/model';
import { formatEventWindowPoint, hasActiveStaffInvitedBy } from './event-staff-texts';

describe('event-staff-texts (EE RN05 e RN10)', () => {
  it('formata a janela no fuso do casamento, com 0h na meia-noite e ano só quando diferente', () => {
    const now = new Date('2026-10-01T12:00:00Z');
    expect(
      formatEventWindowPoint({
        at: '2026-11-13T03:00:00Z',
        timezone: 'America/Sao_Paulo',
        withAs: true,
        now,
      }),
    ).toBe('13 de nov., às 0h');

    expect(
      formatEventWindowPoint({
        at: '2026-11-15T15:00:00Z',
        timezone: 'America/Sao_Paulo',
        withAs: false,
        now,
      }),
    ).toBe('15 de nov., 12h');

    expect(
      formatEventWindowPoint({
        at: '2027-01-10T21:45:00Z',
        timezone: 'America/Sao_Paulo',
        withAs: true,
        now,
      }),
    ).toBe('10 de jan. de 2027, às 18h45');
  });

  it('detecta equipe vigente convidada pela cerimonialista, ignorando convite vencido', () => {
    const people: EventStaffPersonResponse[] = [
      {
        id: 'es1',
        email: 'carla@exemplo.com',
        name: 'Carla',
        status: 'accepted',
        invitedBy: 'Juliana Prado',
        expiresAt: null,
        acceptedAt: '2026-11-10T12:00:00Z',
      },
      {
        id: 'es2',
        email: 'vencido@exemplo.com',
        name: null,
        status: 'expired',
        invitedBy: 'Outra Pessoa',
        expiresAt: '2026-10-01T12:00:00Z',
        acceptedAt: null,
      },
    ];
    expect(hasActiveStaffInvitedBy({ people, inviterName: 'Juliana Prado' })).toBe(true);
    expect(hasActiveStaffInvitedBy({ people, inviterName: 'Outra Pessoa' })).toBe(false);
    expect(hasActiveStaffInvitedBy({ people, inviterName: 'Ana Beatriz' })).toBe(false);
  });
});
