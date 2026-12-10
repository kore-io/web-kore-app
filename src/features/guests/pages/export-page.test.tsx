import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

const me = {
  user: {
    id: 'u1',
    name: 'Ana Beatriz Moreira',
    email: 'ana.moreira@gmail.com',
    platformRole: 'none',
  },
  activeProfile: 'couple',
  authenticatedAt: '2026-11-05T12:00:00Z',
  memberships: [
    {
      weddingId: 'w1',
      role: 'owner',
      weddingName: 'Ana & Marcos',
      eventDate: '2026-11-14',
      city: 'Campinas',
      state: 'SP',
    },
  ],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
};

const tags = [
  { id: 't1', name: 'Família da Ana', color: 'wine', guests: 0 },
  { id: 't2', name: 'Padrinhos', color: 'champagne', guests: 12 },
];

let clicked: { href: string; download: string }[] = [];

beforeEach(() => {
  clicked = [];
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:kore/1', revokeObjectURL: vi.fn() }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push({ href: this.getAttribute('href') ?? '', download: this.download });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mockExport({
  confirmed = 0,
  pending = 142 - confirmed,
  declined = 0,
  namedGuests = 140,
  blocked = false,
  tagList = tags,
  exportResponse = () =>
    new Response(new Blob(['x']), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition':
          'attachment; filename="convidados-ana-e-marcos-2026-11-11.xlsx"; filename*=UTF-8\'\'convidados-ana-e-marcos-2026-11-11.xlsx',
      },
    }),
}: {
  confirmed?: number;
  pending?: number;
  declined?: number;
  namedGuests?: number;
  blocked?: boolean;
  tagList?: typeof tags;
  exportResponse?: (path: string) => Response | Promise<Response>;
} = {}) {
  const exports: string[] = [];
  mockApi(({ path }) => {
    if (path === '/v1/me') {
      return Response.json({
        ...me,
        memberships: [
          {
            ...me.memberships[0],
            lifecycle: { blocked, deletionScheduledFor: null },
          },
        ],
      });
    }
    if (path === '/v1/weddings/w1/tags') return Response.json({ limit: 10, data: tagList });
    if (path.startsWith('/v1/weddings/w1/parties')) {
      return Response.json({
        summary: {
          guests: confirmed + pending + declined,
          namedGuests,
          parties: 58,
          confirmed,
          declined,
          pending,
        },
        total: 58,
        data: [],
        nextCursor: null,
      });
    }
    if (path.startsWith('/v1/weddings/w1/guests/export')) {
      exports.push(path);
      return exportResponse(path);
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return exports;
}

describe('Convidados › Exportar (Exportação RN01 a RN06; decisão 212)', () => {
  it('sem confirmados: começa em Todos com o namedGuests, Confirmados (0) desabilitado e sem o texto do buffet', async () => {
    mockExport();
    renderRoute({ url: '/app/convidados/exportar' });
    const all = await screen.findByRole('radio', { name: 'Todos (140)' });
    expect(all).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Confirmados (0)' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Excel (.xlsx)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'PDF para impressão' })).not.toBeChecked();
    expect(screen.getByRole('group', { name: 'Formato' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Quem entra' })).toBeInTheDocument();
    const columns = within(screen.getByRole('group', { name: 'Colunas' })).getAllByRole('checkbox');
    expect(
      columns.map((box) => [box.closest('label')?.textContent, (box as HTMLInputElement).checked]),
    ).toEqual([
      ['Nome', true],
      ['Grupo', true],
      ['Faixa etária', true],
      ['Restrição alimentar', true],
      ['Resposta', true],
      ['Telefone de contato', false],
      ['Tags', false],
      ['Mesa', false],
      ['Chegou', false],
    ]);
    expect(screen.queryByText(/Para o buffet/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Exportar 140 convidados' })).toBeEnabled();
    const tabs = screen.getByRole('navigation', { name: 'Convidados' });
    expect(within(tabs).getByRole('link', { current: 'page' })).toHaveTextContent('Exportar');
  });

  it('com confirmados: começa em Confirmados, com o texto do buffet no plural e no singular', async () => {
    mockExport({ confirmed: 96 });
    const { unmount } = renderRoute({ url: '/app/convidados/exportar' });
    expect(await screen.findByRole('radio', { name: 'Confirmados (96)' })).toBeChecked();
    expect(
      screen.getByText(
        'Para o buffet: nome, faixa etária e restrição alimentar dos 96 confirmados.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar 96 convidados' })).toBeEnabled();
    unmount();
    mockExport({ confirmed: 1 });
    renderRoute({ url: '/app/convidados/exportar' });
    expect(
      await screen.findByText(
        'Para o buffet: nome, faixa etária e restrição alimentar de 1 confirmado.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar 1 convidado' })).toBeEnabled();
  });

  it('Exportar pede o arquivo com as escolhas e baixa com o nome da API (RN01, RN04, RN09)', async () => {
    const user = userEvent.setup();
    const exports = mockExport();
    renderRoute({ url: '/app/convidados/exportar' });
    await user.click(await screen.findByRole('button', { name: 'Exportar 140 convidados' }));
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(exports).toEqual([
      '/v1/weddings/w1/guests/export?format=xlsx&who=all&columns=name%2Cparty%2CageGroup%2CdietaryRestriction%2Crsvp',
    ]);
    expect(clicked[0]).toEqual({
      href: 'blob:kore/1',
      download: 'convidados-ana-e-marcos-2026-11-11.xlsx',
    });
  });

  it('PDF, Por tag e as colunas desmarcadas por padrão (RN02, RN04, RN05)', async () => {
    const user = userEvent.setup();
    const exports = mockExport();
    renderRoute({ url: '/app/convidados/exportar' });
    await user.click(await screen.findByRole('radio', { name: 'PDF para impressão' }));
    await user.click(screen.getByRole('radio', { name: 'Por tag' }));
    const select = screen.getByRole('combobox', { name: 'Tag' });
    expect(select).toHaveValue('t2');
    expect(screen.getByRole('option', { name: 'Família da Ana (0)' })).toBeDisabled();
    expect(screen.getByRole('option', { name: 'Padrinhos (12)' })).toBeEnabled();
    await user.click(screen.getByRole('checkbox', { name: 'Telefone de contato' }));
    await user.click(screen.getByRole('checkbox', { name: 'Tags' }));
    await user.click(screen.getByRole('checkbox', { name: 'Resposta' }));
    await user.click(screen.getByRole('button', { name: 'Exportar 12 convidados' }));
    await waitFor(() => expect(exports).toHaveLength(1));
    const query = new URLSearchParams(exports[0]?.split('?')[1]);
    expect(Object.fromEntries(query)).toEqual({
      format: 'pdf',
      who: 'tag',
      columns: 'name,party,ageGroup,dietaryRestriction,phone,tags',
      tag: 't2',
    });
  });

  it('sem coluna marcada, Exportar fica desabilitado (RN04)', async () => {
    const user = userEvent.setup();
    mockExport();
    renderRoute({ url: '/app/convidados/exportar' });
    await screen.findByRole('radio', { name: 'Todos (140)' });
    for (const name of ['Nome', 'Grupo', 'Faixa etária', 'Restrição alimentar', 'Resposta']) {
      await user.click(screen.getByRole('checkbox', { name }));
    }
    expect(screen.getByRole('button', { name: 'Exportar 140 convidados' })).toBeDisabled();
  });

  it('sem tag com convidado, Por tag fica desabilitado', async () => {
    mockExport({ tagList: [] });
    renderRoute({ url: '/app/convidados/exportar' });
    expect(await screen.findByRole('radio', { name: 'Por tag' })).toBeDisabled();
  });

  it('erro da API mostra o aviso genérico e não baixa', async () => {
    const user = userEvent.setup();
    mockExport({
      exportResponse: () => apiError({ status: 429, body: { error: 'RATE_LIMITED' } }),
    });
    renderRoute({ url: '/app/convidados/exportar' });
    await user.click(await screen.findByRole('button', { name: 'Exportar 140 convidados' }));
    expect(
      await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.'),
    ).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
  });

  it('Excel envia Mesa e Chegou quando marcadas; PDF oculta as duas e não as envia (RN12; 407(4))', async () => {
    const user = userEvent.setup();
    const exports = mockExport({ confirmed: 10 });
    renderRoute({ url: '/app/convidados/exportar' });
    await screen.findByRole('radio', { name: 'Confirmados (10)' });

    await user.click(screen.getByRole('checkbox', { name: 'Mesa' }));
    await user.click(screen.getByRole('checkbox', { name: 'Chegou' }));
    await user.click(screen.getByRole('button', { name: 'Exportar 10 convidados' }));
    await waitFor(() => expect(exports).toHaveLength(1));
    const xlsxQuery = new URLSearchParams(exports[0]?.split('?')[1]);
    expect(Object.fromEntries(xlsxQuery)).toEqual({
      format: 'xlsx',
      who: 'confirmed',
      columns: 'name,party,ageGroup,dietaryRestriction,rsvp,table,checkedIn',
    });

    // Ao trocar para PDF, Mesa e Chegou somem das opções e não entram na query.
    await user.click(screen.getByRole('radio', { name: 'PDF para impressão' }));
    expect(screen.queryByRole('checkbox', { name: 'Mesa' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Chegou' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Exportar 10 convidados' }));
    await waitFor(() => expect(exports).toHaveLength(2));
    const pdfQuery = new URLSearchParams(exports[1]?.split('?')[1]);
    expect(Object.fromEntries(pdfQuery)).toEqual({
      format: 'pdf',
      who: 'confirmed',
      columns: 'name,party,ageGroup,dietaryRestriction,rsvp',
    });

    // Desmarcar as 5 colunas do PDF desabilita Exportar mesmo com Mesa/Chegou marcadas no Excel.
    for (const name of ['Nome', 'Grupo', 'Faixa etária', 'Restrição alimentar', 'Resposta']) {
      await user.click(screen.getByRole('checkbox', { name }));
    }
    expect(screen.getByRole('button', { name: 'Exportar 10 convidados' })).toBeDisabled();
  });

  it('Lista da portaria baixa PDF sem who nem columns, bloqueia duplo clique e mostra erro (RN13; 430, 460, 466)', async () => {
    let resolveExport!: (response: Response) => void;
    const exports = mockExport({
      confirmed: 0,
      pending: 3,
      exportResponse: () =>
        new Promise<Response>((resolve) => {
          resolveExport = resolve;
        }),
    });
    renderRoute({ url: '/app/convidados/exportar' });

    const section = await screen.findByRole('region', { name: 'Lista da portaria' });
    expect(
      within(section).getByText(
        'PDF com confirmados e pendentes, por nome e por mesa, para usar se faltar sinal na festa. Sem restrição alimentar.',
      ),
    ).toBeInTheDocument();
    const button = within(section).getByRole('button', { name: 'Baixar a Lista da portaria' });
    expect(button).toBeEnabled();

    // Duplo clique síncrono dispara apenas 1 GET ?format=door_list (decisão 430 e 466).
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(resolveExport).toBeDefined());
    expect(exports).toEqual(['/v1/weddings/w1/guests/export?format=door_list']);
    resolveExport(
      new Response(new Blob(['%PDF-1.4']), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition':
            'attachment; filename="lista-da-portaria-ana-e-marcos-2026-11-14.pdf"',
        },
      }),
    );
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0]).toEqual({
      href: 'blob:kore/1',
      download: 'lista-da-portaria-ana-e-marcos-2026-11-14.pdf',
    });
  });

  it('Lista da portaria fica desabilitada com motivo visível sem confirmados nem pendentes (Pena 12)', async () => {
    mockExport({ confirmed: 0, pending: 0, declined: 4, namedGuests: 4 });
    const { container } = renderRoute({ url: '/app/convidados/exportar' });

    const section = await screen.findByRole('region', { name: 'Lista da portaria' });
    const button = within(section).getByRole('button', { name: 'Baixar a Lista da portaria' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Ainda não há convidados confirmados ou pendentes.');
    await expectNoA11yViolations({ container });
  });

  it('casamento bloqueado mantém Exportar e Lista da portaria liberados; Ver como o casal bloqueia os dois (RN07, RN13)', async () => {
    const user = userEvent.setup();
    const blockedExports = mockExport({ confirmed: 12, pending: 4, blocked: true });
    const { unmount } = renderRoute({ url: '/app/convidados/exportar' });

    const doorButton = await screen.findByRole('button', { name: 'Baixar a Lista da portaria' });
    expect(screen.getByRole('button', { name: 'Exportar 12 convidados' })).toBeEnabled();
    expect(doorButton).toBeEnabled();
    await user.click(doorButton);
    await waitFor(() =>
      expect(blockedExports).toEqual(['/v1/weddings/w1/guests/export?format=door_list']),
    );
    unmount();

    // Ver como o casal (suporte): Exportar e Lista da portaria fechados (Backoffice RN08).
    mockApi(({ path }) => {
      if (path === '/v1/me') {
        return Response.json({
          ...me,
          user: { ...me.user, platformRole: 'support' },
          activeProfile: null,
          profiles: [],
          memberships: [],
          supportSession: {
            supportSessionId: 's1',
            weddingId: 'w1',
            coupleNames: 'Ana & Marcos',
            partnerNames: ['Ana', 'Marcos'],
            lifecycle: {
              status: 'published',
              blocked: false,
              endDate: '2027-02-14',
              graceUntil: null,
              expiredAt: null,
              paidThrough: '2027-02-14',
              deletionScheduledFor: null,
            },
            startedAt: '2026-11-14T17:00:00.000Z',
            expiresAt: '2026-11-14T17:30:00.000Z',
          },
        });
      }
      if (path === '/v1/weddings/w1/site') {
        return Response.json({ timezone: 'America/Sao_Paulo', songSuggestionEnabled: false });
      }
      if (path === '/v1/weddings/w1/tags') return Response.json({ limit: 10, data: tags });
      if (path.startsWith('/v1/weddings/w1/parties')) {
        return Response.json({
          summary: {
            guests: 20,
            namedGuests: 20,
            parties: 8,
            confirmed: 12,
            declined: 0,
            pending: 8,
          },
          total: 8,
          data: [],
          nextCursor: null,
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/admin/ver-como/w1/convidados/exportar' });
    const supportDoorBtn = await screen.findByRole('button', {
      name: 'Baixar a Lista da portaria',
    });
    expect(screen.getByRole('button', { name: 'Exportar 12 convidados' })).toBeDisabled();
    expect(supportDoorBtn).toBeDisabled();
    expect(supportDoorBtn).toHaveAccessibleDescription('Somente leitura no Ver como o casal.');
  });

  it('erro da API na Lista da portaria mostra o aviso genérico e não baixa (RN11)', async () => {
    const user = userEvent.setup();
    mockExport({
      confirmed: 5,
      exportResponse: () => apiError({ status: 409, body: { error: 'NOTHING_TO_EXPORT' } }),
    });
    renderRoute({ url: '/app/convidados/exportar' });
    await user.click(await screen.findByRole('button', { name: 'Baixar a Lista da portaria' }));
    expect(
      await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.'),
    ).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
  });

  it('é acessível', async () => {
    const user = userEvent.setup();
    mockExport({ confirmed: 96 });
    const { container } = renderRoute({ url: '/app/convidados/exportar' });
    await screen.findByRole('radio', { name: 'Confirmados (96)' });
    await expectNoA11yViolations({ container });
    await user.click(screen.getByRole('radio', { name: 'Por tag' }));
    await expectNoA11yViolations({ container });
  });
});
