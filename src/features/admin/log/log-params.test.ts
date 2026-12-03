import { describe, expect, it } from 'vitest';
import { logPeriod, readLogView, writeLogView } from './log-params';

const USER = '7c2d9e40-5b1a-4c3d-8e6f-0a1b2c3d4e5f';

describe('os filtros do Log no endereço (415(3) e (5))', () => {
  it('quem agiu é uma pessoa ou o sistema: na leitura e na escrita', () => {
    const view = readLogView(new URLSearchParams(`userId=${USER}&actorKind=system`));
    expect(view).toMatchObject({ system: true, userId: undefined });
    expect(writeLogView({ system: true, userId: USER, page: 1 }).toString()).toBe(
      'actorKind=system',
    );
  });

  it('só com o "Até", 30 dias contando o dele, desde a meia-noite (426(3))', () => {
    expect(logPeriod({ from: undefined, to: '2026-03-01' })).toEqual({
      from: '2026-01-31T03:00:00.000Z',
      to: '2026-03-02T02:59:59.999Z',
    });
  });
});
