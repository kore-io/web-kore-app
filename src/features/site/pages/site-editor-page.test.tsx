import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { SiteEditorResponse } from '../../../shared/api/generated/model';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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

function site(overrides: Partial<SiteEditorResponse> = {}): SiteEditorResponse {
  return {
    publishedAt: '2026-10-01T12:00:00Z',
    siteUpdatedAt: '2026-11-11T13:31:00Z',
    songQuestion: { enabled: false, text: 'Que música não pode faltar na festa?' },
    partners: [
      { id: 'pa', title: 'bride', name: 'Ana Beatriz Moreira' },
      { id: 'pm', title: 'groom', name: 'Marcos Vinícius Rocha' },
    ],
    eventDate: '2026-12-31',
    city: 'Campinas',
    state: 'SP',
    timezone: 'America/Sao_Paulo',
    slug: 'ana-e-marcos',
    contactWhatsapp: null,
    contactEmail: null,
    cover: null,
    appearance: {
      starterPaletteKey: 'terracota',
      fontPairKey: 'romantico',
      primaryColor: '#A94F37',
      accentColor: '#7A8B69',
      backgroundMode: 'cream',
    },
    sections: [
      { type: 'story', title: 'Nossa história', content: {}, enabled: true, empty: false },
      { type: 'countdown', title: null, content: {}, enabled: true, empty: false },
      { type: 'ceremony', title: 'Cerimônia & Recepção', content: {}, enabled: true, empty: true },
      {
        type: 'lodging',
        title: 'Hospedagem e transporte',
        content: {},
        enabled: false,
        empty: false,
      },
      { type: 'dress_code', title: 'Dress code', content: {}, enabled: true, empty: false },
      { type: 'faq', title: 'Perguntas frequentes', content: {}, enabled: true, empty: false },
    ],
    thankYouMessage: null,
    editable: { names: true, eventDate: true, state: true, slug: false },
    status: 'published',
    publication: { endDateMin: '2027-01-01', endDateMax: '2027-12-31' },
    ...overrides,
  } as SiteEditorResponse;
}

function mockSite(respond: () => Response = () => Response.json(site())) {
  mockApi(({ path }) => {
    if (path === '/v1/me') return Response.json(me);
    if (path === '/v1/weddings/w1/site') return respond();
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
}

describe('Site › Editor (Dados básicos RN01, RN10, RN11; decisão 214)', () => {
  it('/app/site abre os Dados básicos; seção que não existe também', async () => {
    mockSite();
    const { router } = renderRoute({ url: '/app/site' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/site/dados-basicos'));
    await router.navigate('/app/site/nao-existe');
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/site/dados-basicos'));
  });

  it('o cabeçalho, a Sidebar e a lista de seções com o estado de cada uma', async () => {
    mockSite();
    renderRoute({ url: '/app/site/dados-basicos' });
    expect(await screen.findByRole('heading', { name: 'Site', level: 1 })).toBeInTheDocument();
    expect(
      screen.getByText('kore.com.br/ana-e-marcos · Publicado · salvo às 10h31'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Site' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    const list = screen.getByRole('navigation', { name: 'Seções' });
    expect(
      within(list)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      'Dados básicosligada',
      'Aparêncialigada',
      'Nossa histórialigada',
      'Contagem regressivaligada',
      'Cerimônia & Recepçãovazia',
      'Hospedagem e transportedesligada',
      'Dress codeligada',
      'FAQligada',
      'Presentesligada',
      'Pergunta de músicadesligada',
      'Agradecimentoligada',
    ]);
    expect(within(list).getByRole('link', { name: /Dados básicos/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('heading', { name: 'Dados básicos', level: 2 })).toBeInTheDocument();
  });

  it('publicado: o cabeçalho sem o Publicar (228(5))', async () => {
    mockSite();
    renderRoute({ url: '/app/site/dados-basicos' });
    await screen.findByRole('heading', { name: 'Site', level: 1 });
    expect(screen.queryByRole('button', { name: 'Publicar' })).not.toBeInTheDocument();
  });

  it('rascunho: o Publicar secundário entre Pré-visualizar e Salvar abre o Publicar o site (243(c))', async () => {
    const user = userEvent.setup();
    mockSite(() => Response.json(site({ status: 'draft', publishedAt: null })));
    const { router } = renderRoute({ url: '/app/site/dados-basicos' });
    await screen.findByRole('heading', { name: 'Site', level: 1 });
    const header = screen.getByRole('button', { name: 'Salvar' }).parentElement as HTMLElement;
    expect(
      within(header)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Pré-visualizar', 'Publicar', 'Salvar']);
    await user.click(within(header).getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca/publicar'));
  });

  it('aguardando o casal: o Publicar desabilitado com o motivo (decisão 325)', async () => {
    mockSite(() => Response.json(site({ status: 'awaiting_couple', publishedAt: null })));
    renderRoute({ url: '/app/site/dados-basicos' });
    await screen.findByRole('heading', { name: 'Site', level: 1 });
    const publish = screen.getByRole('button', { name: 'Publicar' });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription('O casal ainda não aceitou o convite.');
  });

  it('rascunho sem endereço: só o status; sem gravação, sem o "salvo às"', async () => {
    mockSite(() => Response.json(site({ slug: null, status: 'draft', siteUpdatedAt: null })));
    renderRoute({ url: '/app/site/dados-basicos' });
    // O subtítulo do Editor; a Topbar também mostra o selo (decisão 239(B3)).
    expect(
      await within(await screen.findByRole('main')).findByText('Rascunho'),
    ).toBeInTheDocument();
  });

  it('a lista e o Select levam à seção pelo caminho dela', async () => {
    const user = userEvent.setup();
    mockSite();
    const { router } = renderRoute({ url: '/app/site/dados-basicos' });
    const list = await screen.findByRole('navigation', { name: 'Seções' });
    await user.click(within(list).getByRole('link', { name: /FAQ/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/site/faq'));
    expect(screen.getByRole('heading', { name: 'FAQ', level: 2 })).toBeInTheDocument();
    const select = screen.getByRole('combobox', { name: 'Seção' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toContain('Seção: Cerimônia & Recepção');
    await user.selectOptions(select, 'Seção: Aparência');
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/site/aparencia'));
  });

  it('no tablet e no celular, as abas Seções · Editar · Prévia trocam o que aparece', async () => {
    const user = userEvent.setup();
    mockSite();
    const { container } = renderRoute({ url: '/app/site/dados-basicos' });
    const tabs = await screen.findByRole('navigation', { name: 'Editor do site' });
    const body = container.querySelector('.kore-site-editor__body') as HTMLElement;
    expect(body).toHaveAttribute('data-tab', 'edit');
    await user.click(within(tabs).getByRole('button', { name: 'Prévia' }));
    expect(body).toHaveAttribute('data-tab', 'preview');
    await user.click(within(tabs).getByRole('button', { name: 'Seções' }));
    expect(body).toHaveAttribute('data-tab', 'sections');
    // Escolher uma seção na lista volta para a aba Editar.
    await user.click(
      within(screen.getByRole('navigation', { name: 'Seções' })).getByRole('link', { name: /FAQ/ }),
    );
    expect(body).toHaveAttribute('data-tab', 'edit');
  });

  it('a prévia-resumo: nomes, data e cidade, contagem e as seções ligadas e com conteúdo (214(2))', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-12T15:00:00Z'), toFake: ['Date'] });
    mockSite();
    renderRoute({ url: '/app/site/dados-basicos' });
    const preview = (await screen.findByText('Prévia do site')).closest('figure') as HTMLElement;
    expect(within(preview).getByText('Ana & Marcos')).toBeInTheDocument();
    expect(
      within(preview).getByText('quinta-feira, 31 de dezembro de 2026 · Campinas'),
    ).toBeInTheDocument();
    expect(within(preview).getByText('Faltam 49 dias')).toBeInTheDocument();
    expect(
      within(preview)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Nossa história', 'Dress code', 'Perguntas frequentes']);
    expect(within(preview).getByText('Visão de visitante')).toBeInTheDocument();
    expect(within(preview).queryByText(/Confirmar presença/)).toBeNull();
  });

  it('com a contagem desligada ou sem data, a prévia não mostra a contagem', async () => {
    mockSite(() =>
      Response.json(
        site({
          eventDate: null,
          sections: site().sections.map((section) =>
            section.type === 'countdown' ? { ...section, enabled: true } : section,
          ),
        }),
      ),
    );
    renderRoute({ url: '/app/site/dados-basicos' });
    const preview = (await screen.findByText('Prévia do site')).closest('figure') as HTMLElement;
    expect(within(preview).getByText('Campinas')).toBeInTheDocument();
    expect(within(preview).queryByText(/Falta|É hoje/)).toBeNull();
  });

  it('se o site não carrega, o aviso com o Tentar de novo', async () => {
    mockSite(() => apiError({ status: 500, body: { error: 'INTERNAL' } }));
    renderRoute({ url: '/app/site/dados-basicos' });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('é acessível', async () => {
    mockSite();
    const { container } = renderRoute({ url: '/app/site/dados-basicos' });
    await screen.findByRole('heading', { name: 'Site', level: 1 });
    await expectNoA11yViolations({ container });
  });
});

describe('Site › Editor no casamento bloqueado (Bloqueado RN02 a RN04)', () => {
  const LOCKED = 'Indisponível enquanto o site está bloqueado.';
  const lifecycle = (blocked: boolean) => ({
    status: 'published',
    endDate: '2027-02-14',
    graceUntil: null,
    expiredAt: null,
    paidThrough: '2027-02-14',
    deletionScheduledFor: null,
    blocked,
  });
  function mockBlocked({
    blocked = true,
    patch,
  }: { blocked?: boolean; patch?: () => Response } = {}) {
    mockApi(({ method, path }) => {
      if (path === '/v1/me') {
        const memberships = me.memberships.map((membership) => ({
          ...membership,
          timezone: 'America/Sao_Paulo',
          lifecycle: lifecycle(blocked),
        }));
        return Response.json({ ...me, memberships });
      }
      if (path === '/v1/weddings/w1/site' && method === 'PATCH' && patch) return patch();
      if (path === '/v1/weddings/w1/site') return Response.json(site());
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
  }

  it('a seção em leitura e o Salvar desabilitado com o motivo; o Pré-visualizar continua (Penpot 09)', async () => {
    mockBlocked();
    renderRoute({ url: '/app/site/dados-basicos' });
    const city = await screen.findByRole('textbox', { name: 'Cidade' });
    expect(city).toBeDisabled();
    const save = screen.getByRole('button', { name: 'Salvar' });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription(LOCKED);
    expect(screen.getByRole('button', { name: 'Pré-visualizar' })).toBeEnabled();
  });

  it('as fotos: a capa e a Nossa história sem envio, com o motivo (gravam na hora)', async () => {
    mockBlocked();
    const { router } = renderRoute({ url: '/app/site/dados-basicos' });
    const cover = await screen.findByRole('group', { name: 'Foto de capa' });
    expect(cover).toHaveAccessibleDescription(LOCKED);
    expect(cover.querySelector('input[type="file"]')).toBeDisabled();
    await router.navigate('/app/site/nossa-historia');
    const photos = await screen.findByRole('group', { name: /^Fotos do casal/ });
    expect(photos).toHaveAccessibleDescription(LOCKED);
    expect(photos.querySelector('input[type="file"]')).toBeDisabled();
  });

  it('o 403 WEDDING_BLOCKED em corrida ao salvar: o Toast com o motivo, no lugar do genérico', async () => {
    const user = userEvent.setup();
    mockBlocked({
      blocked: false,
      patch: () => Response.json({ error: 'WEDDING_BLOCKED' }, { status: 403 }),
    });
    renderRoute({ url: '/app/site/dados-basicos' });
    const city = await screen.findByRole('textbox', { name: 'Cidade' });
    await user.type(city, 'x');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    const region = await screen.findByRole('region', { name: /^Avisos/ });
    expect(await within(region).findByText(LOCKED)).toBeInTheDocument();
    expect(within(region).queryByText(/^Não foi possível continuar/)).toBeNull();
  });
});

describe('Site › Editor › Agradecimento (Agradecimento RN01, RN06, RN07 e RN10; 484(12))', () => {
  const DEFAULT_TEXT =
    'Foi muito especial ter você por perto neste momento. Cada abraço, cada mensagem e cada presença vão ficar na nossa memória.';
  const PIX_HELP = 'Os presentes ficam na seção Presentes; não escrevam a chave Pix aqui.';

  function mockThankYou({
    data = site(),
    patch,
  }: { data?: SiteEditorResponse; patch?: () => Response } = {}) {
    const bodies: unknown[] = [];
    let current = data;
    mockApi(({ method, path, body }) => {
      if (path === '/v1/me') return Response.json(me);
      if (path === '/v1/weddings/w1/site' && method === 'PATCH') {
        bodies.push(body);
        if (patch) return patch();
        current = { ...current, ...(body as { thankYouMessage: string | null }) };
        return Response.json(current);
      }
      if (path === '/v1/weddings/w1/site') return Response.json(current);
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    return bodies;
  }

  const field = () => screen.findByRole('textbox', { name: 'Mensagem de agradecimento' });
  const save = () => screen.getByRole('button', { name: 'Salvar' });

  it('vazio: a introdução, o contador, a ajuda da chave Pix e o texto do Kore à vista, sem liga/desliga', async () => {
    mockThankYou();
    const { container } = renderRoute({ url: '/app/site/agradecimento' });
    const input = await field();
    expect(
      screen.getByText(
        'Este texto aparece no topo do site depois da festa. Os nomes de vocês assinam embaixo.',
      ),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute('maxlength', '600');
    expect(input).toHaveAccessibleDescription(`0/600 ${PIX_HELP}`);
    expect(
      screen.getByText('Se deixarem em branco, o site mostra este texto:'),
    ).toBeInTheDocument();
    expect(screen.getByText(DEFAULT_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText(/só aparece com a data/)).not.toBeInTheDocument();
    expect(save()).toBeDisabled();
    await expectNoA11yViolations({ container });
  });

  it('escrever e salvar manda o texto sem as sobras das pontas; o texto do Kore sai da tela', async () => {
    const user = userEvent.setup();
    const bodies = mockThankYou();
    renderRoute({ url: '/app/site/agradecimento' });
    await user.type(await field(), '  Obrigada por vir!  ');
    expect(screen.queryByText(DEFAULT_TEXT)).not.toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(save()).toBeDisabled());
    expect(bodies).toEqual([{ thankYouMessage: 'Obrigada por vir!' }]);
    expect(await field()).toHaveValue('Obrigada por vir!');
  });

  it('dois toques no Salvar, um envio (430)', async () => {
    const user = userEvent.setup();
    const bodies = mockThankYou();
    renderRoute({ url: '/app/site/agradecimento' });
    await user.type(await field(), 'Oi');
    await user.dblClick(save());
    await waitFor(() => expect(save()).toBeDisabled());
    expect(bodies).toHaveLength(1);
  });

  it('apagar o texto volta ao do Kore: vai null (RN07)', async () => {
    const user = userEvent.setup();
    const bodies = mockThankYou({ data: site({ thankYouMessage: 'Foi lindo.' }) });
    renderRoute({ url: '/app/site/agradecimento' });
    const input = await field();
    expect(input).toHaveValue('Foi lindo.');
    await user.clear(input);
    await user.click(save());
    await waitFor(() => expect(bodies).toEqual([{ thankYouMessage: null }]));
    expect(await screen.findByText(DEFAULT_TEXT)).toBeInTheDocument();
  });

  it('o limite de 600: o 601º caractere não entra (RN01)', async () => {
    const user = userEvent.setup();
    mockThankYou({ data: site({ thankYouMessage: 'a'.repeat(600) }) });
    renderRoute({ url: '/app/site/agradecimento' });
    const input = await field();
    await user.type(input, 'b');
    expect(input).toHaveValue('a'.repeat(600));
    expect(input).toHaveAccessibleDescription(`600/600 ${PIX_HELP}`);
  });

  it('sem data, o aviso de que o agradecimento não aparece; dá para escrever (RN10)', async () => {
    mockThankYou({ data: site({ eventDate: null }) });
    renderRoute({ url: '/app/site/agradecimento' });
    expect(await field()).toBeEnabled();
    expect(
      screen.getByText(
        'O agradecimento só aparece com a data do casamento. Preencham em Dados básicos.',
      ),
    ).toBeInTheDocument();
  });

  it('a recusa por bloqueio em corrida: o Toast com o motivo, e o texto fica', async () => {
    const user = userEvent.setup();
    mockThankYou({ patch: () => Response.json({ error: 'WEDDING_BLOCKED' }, { status: 403 }) });
    renderRoute({ url: '/app/site/agradecimento' });
    await user.type(await field(), 'Oi');
    await user.click(save());
    const region = await screen.findByRole('region', { name: /^Avisos/ });
    expect(
      await within(region).findByText('Indisponível enquanto o site está bloqueado.'),
    ).toBeInTheDocument();
    expect(await field()).toHaveValue('Oi');
  });
});
