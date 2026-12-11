import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { apiError, mockApi } from '../../../tests/render-route';
import type { PublicSiteResponse } from '../../shared/api/generated/model';
import { siteCsp } from '../edge/csp';
import { SiteApp } from '../site-app';
import { applySiteTheme } from '../theme';
import { isInEventDayWindow, PartyEntryCard } from './party-entry-card';

vi.mock('../fonts', () => ({ loadSiteFonts: vi.fn(async () => undefined) }));

const SAMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/></svg>';

const baseSite = (overrides: Partial<PublicSiteResponse> = {}): PublicSiteResponse =>
  ({
    slug: 'ana-e-marcos',
    names: 'Ana & Marcos',
    eventDate: '2026-11-14',
    city: 'Campinas',
    state: 'SP',
    timezone: 'America/Sao_Paulo',
    cover: null,
    contact: null,
    viewer: {
      kind: 'party',
      party: {
        name: 'Família Moreira',
        table: { together: 'Mesa 7' },
        entryQr: null,
        entryQrPreview: false,
        tableHiddenReason: null,
      },
      preview: null,
    },
    appearance: {
      fontPairKey: 'classico',
      primaryColor: '#2F4B6E',
      primaryForeground: '#FFFFFF',
      accentColor: '#C9A66B',
      backgroundMode: 'light',
    },
    sections: [{ type: 'story', title: 'Nossa história', content: { text: 'Oi.', images: [] } }],
    ...overrides,
  }) as unknown as PublicSiteResponse;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-site-fonts');
  document.documentElement.removeAttribute('data-site-background');
  document.documentElement.removeAttribute('style');
});

describe('isInEventDayWindow (MQ RN04, RN05 e RN11)', () => {
  it('respeita exatamente véspera 00h até dia seguinte 12h em São Paulo, Manaus e fuso nulo', () => {
    // São Paulo (UTC-3): 13/11 00:00 = 03:00Z .. 15/11 12:00 = 15:00Z
    expect(
      isInEventDayWindow({
        eventDate: '2026-11-14',
        timezone: 'America/Sao_Paulo',
        now: new Date('2026-11-13T02:59:59Z'),
      }),
    ).toBe(false);
    expect(
      isInEventDayWindow({
        eventDate: '2026-11-14',
        timezone: 'America/Sao_Paulo',
        now: new Date('2026-11-13T03:00:00Z'),
      }),
    ).toBe(true);
    expect(
      isInEventDayWindow({
        eventDate: '2026-11-14',
        timezone: 'America/Sao_Paulo',
        now: new Date('2026-11-15T14:59:59Z'),
      }),
    ).toBe(true);
    expect(
      isInEventDayWindow({
        eventDate: '2026-11-14',
        timezone: 'America/Sao_Paulo',
        now: new Date('2026-11-15T15:00:00Z'),
      }),
    ).toBe(false);

    // Manaus (UTC-4): 13/11 00:00 = 04:00Z .. 15/11 12:00 = 16:00Z
    expect(
      isInEventDayWindow({
        eventDate: '2026-11-14',
        timezone: 'America/Manaus',
        now: new Date('2026-11-13T03:30:00Z'),
      }),
    ).toBe(false);
    expect(
      isInEventDayWindow({
        eventDate: '2026-11-14',
        timezone: 'America/Manaus',
        now: new Date('2026-11-15T15:30:00Z'),
      }),
    ).toBe(true);

    // Fuso nulo vale America/Sao_Paulo; sem data nunca está na janela.
    expect(
      isInEventDayWindow({
        eventDate: '2026-11-14',
        timezone: null,
        now: new Date('2026-11-13T03:00:00Z'),
      }),
    ).toBe(true);
    expect(
      isInEventDayWindow({
        eventDate: null,
        timezone: 'America/Sao_Paulo',
        now: new Date('2026-11-14T15:00:00Z'),
      }),
    ).toBe(false);
  });
});

describe('Mesa e QR do grupo no site (W6; MQ RN01–RN11; Pena 23–30; decisões 406(10), 410(1), 459(9))', () => {
  it('visitante e grupo sem mesa nem QR não veem o cartão (RN01, RN02, RN03)', () => {
    const { container, rerender } = render(
      <PartyEntryCard
        site={baseSite({ viewer: { kind: 'visitor', party: null, preview: null } })}
      />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <PartyEntryCard
        site={baseSite({
          viewer: {
            kind: 'party',
            party: {
              name: 'Família Moreira',
              table: null,
              entryQr: null,
              entryQrPreview: false,
              tableHiddenReason: null,
            },
            preview: null,
          },
        })}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('grupo junto exibe Sua mesa com nome escapado e aria-label acessível; grupo dividido exibe Mesas do grupo (Pena 23 e 24)', async () => {
    const { container, rerender } = render(
      <PartyEntryCard
        site={baseSite({
          viewer: {
            kind: 'party',
            party: {
              name: 'Família Moreira',
              table: { together: '<b>Padrinhos</b>' },
              entryQr: null,
              entryQrPreview: false,
              tableHiddenReason: null,
            },
            preview: null,
          },
        })}
      />,
    );

    const region = screen.getByRole('region', { name: 'Sua mesa: <b>Padrinhos</b>' });
    expect(region).toBeInTheDocument();
    expect(screen.getByText('Sua mesa')).toBeInTheDocument();
    expect(screen.getByText('<b>Padrinhos</b>')).toBeInTheDocument();
    expect(container.querySelector('b')).toBeNull();
    await expectNoA11yViolations({ container });

    rerender(
      <PartyEntryCard
        site={baseSite({
          viewer: {
            kind: 'party',
            party: {
              name: 'Família Moreira',
              table: {
                guests: [
                  { name: 'Luiz', table: 'Mesa 7' },
                  { name: 'Pedro', table: 'Crianças' },
                ],
              },
              entryQr: null,
              entryQrPreview: false,
              tableHiddenReason: null,
            },
            preview: null,
          },
        })}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Mesas do grupo' })).toBeInTheDocument();
    expect(screen.getByText('Luiz · Mesa 7')).toBeInTheDocument();
    expect(screen.getByText('Pedro · Crianças')).toBeInTheDocument();

    // RN11: grupo dividido COM QR mantém título "Mesas do grupo" e nunca exibe "Entrada na festa".
    rerender(
      <PartyEntryCard
        site={baseSite({
          viewer: {
            kind: 'party',
            party: {
              name: 'Família Moreira',
              table: {
                guests: [
                  { name: 'Luiz', table: 'Mesa 7' },
                  { name: 'Pedro', table: 'Crianças' },
                ],
              },
              entryQr: { svg: SAMPLE_SVG },
              entryQrPreview: false,
              tableHiddenReason: null,
            },
            preview: null,
          },
        })}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Mesas do grupo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mostrar o QR da entrada' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Entrada na festa' })).toBeNull();
  });

  it('só QR mostra Entrada na festa (410(1)) e abre o Dialog em tela cheia via Blob URL compatível com a CSP (RN06; Pena 25–28)', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:kore-qr-1');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    // Garante que a CSP do site continua liberando img-src 'self' blob: para o QR.
    expect(siteCsp({ apiUrl: 'https://api.kore.com.br' })).toContain("img-src 'self' blob:");

    const darkSite = baseSite({
      appearance: {
        fontPairKey: 'classico',
        primaryColor: '#D4AF37',
        primaryForeground: '#111111',
        accentColor: '#C9A66B',
        backgroundMode: 'dark',
      },
      viewer: {
        kind: 'party',
        party: {
          name: 'Família Moreira',
          table: null,
          entryQr: { svg: SAMPLE_SVG },
          entryQrPreview: false,
          tableHiddenReason: null,
        },
        preview: null,
      },
    });
    applySiteTheme({ appearance: darkSite.appearance });

    const { container } = render(<PartyEntryCard site={darkSite} />);
    expect(screen.getByRole('heading', { name: 'Entrada na festa' })).toBeInTheDocument();
    expect(screen.getByText('Mostre este QR na porta da festa.')).toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Mostrar o QR da entrada' });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'QR da entrada' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Família Moreira')).toBeInTheDocument();
    expect(screen.getByText('Mostre este QR na entrada.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Tire um print desta tela agora: no salão pode não ter sinal. Sem o QR, é só dizer seu nome na porta.',
      ),
    ).toBeInTheDocument();

    const qrImg = screen.getByRole('img', { name: 'QR da entrada do grupo Família Moreira' });
    expect(qrImg).toHaveAttribute('src', 'blob:kore-qr-1');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    await expectNoA11yViolations({ container });

    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:kore-qr-1');
    expect(document.activeElement).toBe(trigger);
  });

  it('prévia como grupo mostra nota em Alert de Informação (Pena 29; 480(7)) e bloco "Na prévia, o QR não é gerado." sem token nem img (RN08)', async () => {
    const { container, rerender } = render(
      <PartyEntryCard
        site={baseSite({
          viewer: {
            kind: 'preview',
            party: {
              name: 'Família Moreira',
              table: { together: 'Mesa 7', hidden: true },
              entryQr: null,
              entryQrPreview: true,
              tableHiddenReason: 'setting_off',
            },
            preview: { as: 'party', audience: 'couple', published: true },
          },
        })}
      />,
    );

    const hiddenAlert = screen
      .getByText(
        'Os convidados ainda não veem esta mesa: a chave “Mostrar a mesa no site” está desligada.',
      )
      .closest('.kore-alert--info');
    expect(hiddenAlert).not.toBeNull();
    const qrPlaceholder = screen.getByText('Na prévia, o QR não é gerado.');
    expect(qrPlaceholder).toBeInTheDocument();
    expect(qrPlaceholder).not.toHaveAttribute('role', 'status');
    expect(qrPlaceholder).toHaveClass('kore-site-entry__qr-preview');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mostrar o QR da entrada' })).toBeNull();
    await expectNoA11yViolations({ container });

    rerender(
      <PartyEntryCard
        site={baseSite({
          viewer: {
            kind: 'preview',
            party: {
              name: 'Família Moreira',
              table: { together: 'Mesa 7', hidden: true },
              entryQr: null,
              entryQrPreview: false,
              tableHiddenReason: 'after_window',
            },
            preview: { as: 'party', audience: 'couple', published: true },
          },
        })}
      />,
    );
    expect(
      screen
        .getByText(
          'Os convidados não veem mais esta mesa: ela some às 12h do dia seguinte ao casamento.',
        )
        .closest('.kore-alert--info'),
    ).not.toBeNull();
    expect(screen.queryByText('Na prévia, o QR não é gerado.')).toBeNull();
  });

  it('posiciona o cartão no topo do Início dentro da janela e abaixo do Hero fora dela (MQ RN11)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    mockApi(({ path }) => {
      if (path === '/v1/sites/ana-e-marcos') return Response.json(baseSite());
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    // Dentro da janela (14/11 às 15h): cartão ANTES do Hero.
    vi.setSystemTime(new Date('2026-11-14T18:00:00Z'));
    const { unmount } = render(<SiteApp pathname="/ana-e-marcos" />);
    const cardIn = await screen.findByRole('region', { name: 'Sua mesa: Mesa 7' });
    const heroIn = screen.getByRole('heading', { level: 1, name: 'Ana & Marcos' });
    expect(cardIn.compareDocumentPosition(heroIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();

    // Fora da janela (05/11): cartão DEPOIS do Hero.
    vi.setSystemTime(new Date('2026-11-05T18:00:00Z'));
    render(<SiteApp pathname="/ana-e-marcos" />);
    const cardOut = await screen.findByRole('region', { name: 'Sua mesa: Mesa 7' });
    const heroOut = screen.getByRole('heading', { level: 1, name: 'Ana & Marcos' });
    expect(
      heroOut.compareDocumentPosition(cardOut) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
