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

  it('detecta equipe vigente pelo id do vínculo (480(5)), ignorando homônimos, vencidos e id nulo', () => {
    const people: EventStaffPersonResponse[] = [
      {
        id: 'es1',
        email: 'carla@exemplo.com',
        name: 'Carla',
        status: 'accepted',
        invitedBy: 'Juliana Prado',
        invitedByAccountDeleted: false,
        invitedByMembershipId: 'm2',
        expiresAt: null,
        acceptedAt: '2026-11-10T12:00:00Z',
      },
      {
        id: 'es2',
        email: 'vencido@exemplo.com',
        name: null,
        status: 'expired',
        invitedBy: 'Outra Pessoa',
        invitedByAccountDeleted: false,
        invitedByMembershipId: 'm3',
        expiresAt: '2026-10-01T12:00:00Z',
        acceptedAt: null,
      },
      {
        id: 'es3',
        email: 'sem-vinculo@exemplo.com',
        name: 'Rafael',
        status: 'accepted',
        invitedBy: 'Juliana Prado',
        invitedByAccountDeleted: false,
        invitedByMembershipId: null,
        expiresAt: null,
        acceptedAt: '2026-11-09T12:00:00Z',
      },
    ];
    expect(hasActiveStaffInvitedBy({ people, membershipId: 'm2' })).toBe(true);
    // Mesmo nome, mas outro id de vínculo (homônima) ou vínculo encerrado (nulo) não dispara.
    expect(hasActiveStaffInvitedBy({ people, membershipId: 'm-homonima' })).toBe(false);
    expect(hasActiveStaffInvitedBy({ people, membershipId: 'm3' })).toBe(false);
    expect(hasActiveStaffInvitedBy({ people, membershipId: null })).toBe(false);
  });
});
