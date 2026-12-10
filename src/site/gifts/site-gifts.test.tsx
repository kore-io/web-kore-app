import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { focusManager } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { apiError, mockApi } from '../../../tests/render-route';
import type { PublicSiteResponse } from '../../shared/api/generated/model';
import { SiteHero } from '../components/site-hero';
import { SiteApp } from '../site-app';
import '../i18n';

vi.mock('../fonts', () => ({ loadSiteFonts: vi.fn(async () => undefined) }));

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:qr');
  URL.revokeObjectURL = vi.fn();
});

const SITE_PATH = '/v1/sites/ana-e-marcos';
const LIST_PATH = `${SITE_PATH}/gifts`;
const ITEM_CODE = `${LIST_PATH}/g1/pix-code`;
const FUND_CODE = `${LIST_PATH}/g2/pix-code`;

function siteWith({
  state = 'available',
  kind = 'visitor',
}: { state?: 'available' | 'no_key' | null; kind?: 'visitor' | 'party' | 'preview' } = {}) {
  return {
    slug: 'ana-e-marcos',
    names: 'Ana & Marcos',
    eventDate: '2026-11-14',
    city: 'Campinas',
    state: 'SP',
    timezone: 'America/Sao_Paulo',
    cover: null,
    contact: null,
    plannerCredit: null,
    viewer: {
      kind,
      party: kind === 'party' ? { name: 'Família Moreira' } : null,
      preview: kind === 'preview' ? { published: true, partyId: null } : null,
    },
    appearance: {
      fontPairKey: 'classico',
      primaryColor: '#2F4B6E',
      primaryForeground: '#FFFFFF',
      accentColor: '#C9A66B',
      backgroundMode: 'light',
    },
    sections: state ? [{ type: 'gifts', title: 'Presentes', content: { state } }] : [],
  } as unknown as PublicSiteResponse;
}

const gift = (over: Record<string, unknown>) => ({
  id: 'g1',
  kind: 'item',
  title: 'Jogo de panelas',
  description: 'Para a cozinha nova.',
  image: null,
  amountCents: 45000,
  suggestedAmountsCents: null,
  myDeclaration: null,
  ...over,
});

const list = {
  state: 'available',
  signers: null,
  items: [
    gift({}),
    gift({
      id: 'g2',
      kind: 'fund',
      title: 'Lua de mel em Lisboa',
      description: null,
      image: { url: 'https://cdn/l.jpg', thumbUrl: 'https://cdn/lt.jpg', width: 800, height: 500 },
      amountCents: null,
      suggestedAmountsCents: [10000, 20000, 50000],
    }),
  ],
};

const pix = (amountCents: number) => ({
  amountCents,
  holderName: 'Ana Beatriz Moreira',
  copyPaste: `00020126-${amountCents}`,
  qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
});

type Respond = () => Response | Promise<Response>;

function mockSite({
  site = () => Response.json(siteWith()),
  gifts = () => Response.json(list),
  code = ({ path }: { path: string }) =>
    Response.json(pix(Number(new URLSearchParams(path.split('?')[1]).get('amountCents') ?? 45000))),
}: {
  site?: Respond;
  gifts?: Respond;
  code?: (request: { path: string }) => Response | Promise<Response>;
} = {}) {
  return mockApi(({ path }) => {
    if (path === SITE_PATH) return site();
    if (path === LIST_PATH) return gifts();
    if (path.includes('/pix-code')) return code({ path });
    return apiError({ status: 404, body: { error: 'X' } });
  });
}

const calls = (api: ReturnType<typeof mockSite>, part: string) =>
  api.mock.calls
    .map(([input]) => new URL(String(input)))
    .map((url) => url.pathname + url.search)
    .filter((path) => path.startsWith(part));

function open() {
  const user = userEvent.setup();
  const view = render(
    <StrictMode>
      <SiteApp pathname="/ana-e-marcos" search="" />
    </StrictMode>,
  );
  return { user, ...view };
}

const give = (title: string) => screen.findByRole('button', { name: `Dar presente: ${title}` });

describe('Site do casal › seção Presentes (Presentes no site RN02 a RN04 e RN11)', () => {
  it('a linha no Início, o texto da seção e os cartões na ordem, sem pedir código nenhum', async () => {
    const api = mockSite();
    const { container } = open();
    await give('Jogo de panelas');
    expect(screen.getByText('O Pix vai direto para o casal.')).toBeInTheDocument();
    expect(
      screen.getByText('O Pix vai direto para o casal. Escolham um presente ou uma cota.'),
    ).toBeInTheDocument();
    const section = screen.getByRole('region', { name: 'Presentes' });
    expect(section).toHaveAttribute('id', 'presentes');
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Jogo de panelas', 'Lua de mel em Lisboa']);
    expect(section).toHaveTextContent('R$ 450');
    expect(section).toHaveTextContent('R$ 100 · R$ 200 · R$ 500 · outro valor');
    expect(section).toHaveTextContent('Para a cozinha nova.');
    expect(container.querySelector('img[src="https://cdn/l.jpg"]')).toHaveAttribute('alt', '');
    expect(section.querySelector('progress, [role="progressbar"]')).toBeNull();
    expect(calls(api, ITEM_CODE)).toEqual([]);
    await expectNoA11yViolations({ container });
  });

  it('o menu principal lista "Presentes" depois de "FAQ", apontando para #presentes (RN01)', async () => {
    const base = siteWith();
    mockSite({
      site: () =>
        Response.json({
          ...base,
          sections: [
            {
              type: 'faq',
              title: 'FAQ',
              content: { items: [{ question: 'Há estacionamento?', answer: 'Sim, no local.' }] },
            },
            ...base.sections,
          ],
        }),
    });
    open();
    await give('Jogo de panelas');
    const nav = screen.getByRole('navigation', { name: 'Menu principal' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['FAQ', 'Presentes']);
    expect(within(nav).getByRole('link', { name: 'Presentes' })).toHaveAttribute(
      'href',
      '#presentes',
    );
  });

  it('descrição longa recebe line-clamp-3 no cartão e aparece inteira no modal Dar presente (RN04)', async () => {
    const longDescription =
      'Conjunto completo com cinco panelas de fundo triplo em aço inox, tampas de vidro temperado com saída de vapor e cabos anatômicos para acompanhar nossas primeiras receitas na casa nova. Ideal para o dia a dia e para receber a família nos almoços de domingo com muita fartura e carinho.';
    mockSite({
      gifts: () =>
        Response.json({
          ...list,
          items: [gift({ description: longDescription })],
        }),
    });
    const { user } = open();
    const button = await give('Jogo de panelas');
    const section = screen.getByRole('region', { name: 'Presentes' });
    const cardDescription = within(section).getByText(longDescription);
    expect(cardDescription).toHaveClass('kore-site-gift__description');
    const css = readFileSync(resolve(process.cwd(), 'src/site/gifts/gifts.css'), 'utf8');
    expect(css).toMatch(/\.kore-site-gift__description\s*\{[^}]*line-clamp-3/s);

    await user.click(button);
    const dialog = await screen.findByRole('dialog');
    const modalDescription = within(dialog).getByText(longDescription);
    expect(modalDescription).toBeVisible();
    expect(modalDescription).not.toHaveClass('kore-site-gift__description');
  });

  it('no topo, a linha do Pix vem depois do Confirmar presença (decisões 421(3) e 422(4))', () => {
    render(
      <SiteHero
        site={siteWith({ kind: 'party' })}
        now={new Date('2026-10-01T12:00:00Z')}
        rsvpHref="/ana-e-marcos/rsvp"
      />,
    );
    const action = screen.getByRole('link', { name: 'Confirmar presença' });
    const line = screen.getByText('O Pix vai direto para o casal.');
    expect(action.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.nextElementSibling).toBeNull();
  });

  it('sem chave: o aviso, sem cartões e sem a linha no Início', async () => {
    mockSite({
      site: () => Response.json(siteWith({ state: 'no_key' })),
      gifts: () => Response.json({ state: 'no_key', items: [], signers: null }),
    });
    open();
    expect(
      await screen.findByText('A lista de presentes ainda não está disponível.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Dar presente/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/O Pix vai direto/)).not.toBeInTheDocument();
  });

  it('enquanto lê a lista, a seção fica ocupada, sem cartões', async () => {
    mockSite({ gifts: () => new Promise<Response>(() => undefined) });
    open();
    const section = await screen.findByRole('region', { name: 'Presentes' });
    expect(section.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Dar presente/ })).not.toBeInTheDocument();
  });

  it.each([
    [500, 'X', 'Não foi possível carregar os presentes. Confiram a conexão e tentem de novo.'],
    [429, 'RATE_LIMITED', 'Muitos pedidos seguidos. Esperem um minuto e tentem de novo.'],
  ])('a lista com %i: o aviso e o Tentar de novo (decisão 421(1))', async (status, error, text) => {
    let fail = true;
    mockSite({
      gifts: () => (fail ? apiError({ status, body: { error } }) : Response.json(list)),
    });
    const { user } = open();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await give('Jogo de panelas')).toBeInTheDocument();
  });

  it('a seção que sumiu (404 SECTION_UNAVAILABLE): o site é relido e ela sai da página', async () => {
    let gone = false;
    const api = mockSite({
      site: () => Response.json(siteWith(gone ? { state: null } : {})),
      gifts: () => {
        gone = true;
        return apiError({ status: 404, body: { error: 'SECTION_UNAVAILABLE' } });
      },
    });
    open();
    await waitFor(() => expect(calls(api, SITE_PATH).length).toBeGreaterThan(1));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Presentes' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a seção que sumiu não vira aviso de erro, mesmo antes de o site mudar', async () => {
    const api = mockSite({
      gifts: () => apiError({ status: 404, body: { error: 'SECTION_UNAVAILABLE' } }),
    });
    open();
    // O endereço exato: o da lista começa com o do site.
    const siteReads = () => calls(api, SITE_PATH).filter((path) => path === SITE_PATH).length;
    await waitFor(() => expect(siteReads()).toBeGreaterThan(1));
    await act(async () => undefined);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('o site que expirou (410) leva à página de site fora do ar', async () => {
    let gone = false;
    mockSite({
      site: () =>
        gone
          ? apiError({ status: 410, body: { error: 'SITE_EXPIRED' } })
          : Response.json(siteWith()),
      gifts: () => {
        gone = true;
        return apiError({ status: 410, body: { error: 'SITE_EXPIRED' } });
      },
    });
    open();
    expect(
      await screen.findByRole('heading', { name: 'Este site não está mais disponível.' }),
    ).toBeInTheDocument();
  });

  it('na prévia, o Dar presente fica desabilitado, com o motivo uma vez (decisão 421(4))', async () => {
    mockSite({ site: () => Response.json(siteWith({ kind: 'preview' })) });
    open();
    const button = await give('Jogo de panelas');
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Na prévia, o código Pix não é gerado.');
    expect(screen.getAllByText('Na prévia, o código Pix não é gerado.')).toHaveLength(1);
    expect(await give('Lua de mel em Lisboa')).toBeDisabled();
  });
});

describe('Site do casal › Dar presente (Presentes no site RN05 a RN08 e RN10)', () => {
  it('item: o foco no título, o código ao abrir (uma vez, sem valor) e o foco de volta ao fechar', async () => {
    const api = mockSite();
    const { user } = open();
    const button = await give('Jogo de panelas');
    await user.click(button);
    const dialog = screen.getByRole('dialog', { name: 'Jogo de panelas' });
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveFocus();
    expect(dialog).toHaveTextContent('Para a cozinha nova.');
    expect(
      within(dialog)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['1. Confiram o valor', '2. Paguem com Pix']);
    expect(
      await within(dialog).findByRole('img', { name: /^QR code do Pix de R\$\s450$/ }),
    ).toHaveAttribute('src', 'blob:qr');
    expect(dialog).toHaveTextContent('Abram o app do banco e leiam o QR code, ou copiem o código.');
    expect(within(dialog).getByRole('textbox', { name: 'Pix copia e cola' })).toHaveValue(
      '00020126-45000',
    );
    expect(dialog).toHaveTextContent(
      'O Pix vai para Ana Beatriz Moreira. Confira o nome no seu banco antes de pagar.',
    );
    expect(dialog).toHaveTextContent(
      'Entre pelo link do seu convite para deixar uma mensagem ao casal',
    );
    expect(calls(api, ITEM_CODE)).toEqual([ITEM_CODE]);
    await expectNoA11yViolations({ container: dialog });

    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('Copiar código passa a Copiado e avisa o leitor; se a cópia falha, ensina a saída', async () => {
    mockSite();
    const { user } = open();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    write.mockRejectedValueOnce(new Error('negado'));
    await user.click(await give('Jogo de panelas'));
    const copy = await screen.findByRole('button', { name: 'Copiar código' });
    await user.click(copy);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível copiar. Selecionem o código e copiem.',
    );
    await user.click(copy);
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
    expect(screen.getByText('Código copiado.')).toHaveAttribute('aria-live', 'polite');
    expect(write).toHaveBeenLastCalledWith('00020126-45000');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('o grupo identificado não vê a frase do visitante', async () => {
    mockSite({ site: () => Response.json(siteWith({ kind: 'party' })) });
    const { user } = open();
    await user.click(await give('Jogo de panelas'));
    await screen.findByRole('textbox', { name: 'Pix copia e cola' });
    expect(
      screen.queryByText(/Entre pelo link do seu convite para deixar/),
    ).not.toBeInTheDocument();
  });

  it('cota: nada marcado, o código só no Gerar, e mudar o valor tira o anterior (decisão 421(2))', async () => {
    const api = mockSite();
    const { user } = open();
    await user.click(await give('Lua de mel em Lisboa'));
    const dialog = screen.getByRole('dialog', { name: 'Lua de mel em Lisboa' });
    const radios = within(dialog).getAllByRole('radio');
    expect(radios).toHaveLength(4);
    radios.forEach((radio) => expect(radio).not.toBeChecked());
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(calls(api, FUND_CODE)).toEqual([]);

    const generate = within(dialog).getByRole('button', { name: 'Gerar código Pix' });
    await user.click(generate);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Informem o valor.');

    await user.click(within(dialog).getByRole('radio', { name: 'Outro valor' }));
    const amount = within(dialog).getByRole('textbox', { name: 'Valor em reais' });
    await user.click(generate);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Informem o valor.');
    expect(amount).toHaveFocus();
    for (const text of ['0,50', '20000,01', 'cem']) {
      await user.clear(amount);
      await user.type(amount, text);
      await user.click(generate);
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'Escolham um valor de R$ 1 a R$ 20.000.',
      );
    }
    expect(calls(api, FUND_CODE)).toEqual([]);

    await user.clear(amount);
    await user.type(amount, '150,50');
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    await user.click(generate);
    expect(
      await within(dialog).findByRole('img', { name: /^QR code do Pix de R\$\s150,50$/ }),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: /^R\$\s100$/ }));
    expect(within(dialog).queryByRole('img')).not.toBeInTheDocument();
    expect(calls(api, FUND_CODE)).toEqual([`${FUND_CODE}?amountCents=15050`]);
    await user.click(generate);
    expect(
      await within(dialog).findByRole('img', { name: /^QR code do Pix de R\$\s100$/ }),
    ).toBeInTheDocument();
    expect(calls(api, FUND_CODE)).toEqual([
      `${FUND_CODE}?amountCents=15050`,
      `${FUND_CODE}?amountCents=10000`,
    ]);
  });

  it('enquanto gera outro, avisa o leitor e não mostra o código anterior', async () => {
    let hold = false;
    mockSite({
      code: () => (hold ? new Promise<Response>(() => undefined) : Response.json(pix(10000))),
    });
    const { user } = open();
    await user.click(await give('Lua de mel em Lisboa'));
    await user.click(screen.getByRole('radio', { name: /^R\$\s100$/ }));
    await user.click(screen.getByRole('button', { name: 'Gerar código Pix' }));
    await screen.findByRole('textbox', { name: 'Pix copia e cola' });
    hold = true;
    await user.click(screen.getByRole('button', { name: 'Gerar código Pix' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Gerando o código');
    expect(screen.queryByRole('textbox', { name: 'Pix copia e cola' })).not.toBeInTheDocument();
  });

  it.each([
    [404, 'GIFT_NOT_FOUND', 'Este presente não está mais na lista. Fechem e escolham outro.'],
    [409, 'PIX_KEY_UNAVAILABLE', 'A lista de presentes ainda não está disponível.'],
    [404, 'SITE_NOT_FOUND', 'Este site não está mais disponível.'],
  ])(
    '%i %s: o aviso no modal; ao fechar, a página é relida (RN10)',
    async (status, error, text) => {
      const api = mockSite({ code: () => apiError({ status, body: { error } }) });
      const { user } = open();
      await user.click(await give('Jogo de panelas'));
      const dialog = screen.getByRole('dialog');
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(text);
      expect(within(dialog).queryByRole('img')).not.toBeInTheDocument();
      expect(
        within(dialog).queryByRole('button', { name: 'Tentar de novo' }),
      ).not.toBeInTheDocument();
      const before = calls(api, SITE_PATH).length;
      await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));
      await waitFor(() => {
        expect(calls(api, SITE_PATH).length).toBeGreaterThan(before);
        expect(calls(api, LIST_PATH).filter((path) => path === LIST_PATH).length).toBeGreaterThan(
          1,
        );
      });
    },
  );

  it.each([
    [
      429,
      { error: 'RATE_LIMITED' },
      'Muitos pedidos seguidos. Esperem um minuto e tentem de novo.',
    ],
    [503, { error: 'X' }, 'Não foi possível gerar o código. Confiram a conexão e tentem de novo.'],
  ])('%i: o aviso, sem repetir sozinho, e o Tentar de novo', async (status, body, text) => {
    let fail = true;
    const api = mockSite({
      code: () => (fail ? apiError({ status, body }) : Response.json(pix(45000))),
    });
    const { user } = open();
    await user.click(await give('Jogo de panelas'));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(calls(api, ITEM_CODE)).toHaveLength(1);
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('textbox', { name: 'Pix copia e cola' })).toBeInTheDocument();
    expect(calls(api, ITEM_CODE)).toHaveLength(2);
  });

  it('um clique, um pedido: duplo clique no Gerar código Pix e no Tentar de novo (430)', async () => {
    const gate: { release?: () => void } = {};
    const api = mockSite({
      code: () =>
        new Promise<Response>((resolve) => {
          gate.release = () => resolve(apiError({ status: 503, body: { error: 'X' } }));
        }),
    });
    const { user } = open();
    await user.click(await give('Lua de mel em Lisboa'));
    await user.click(screen.getByRole('radio', { name: /^R\$\s100$/ }));
    const generate = screen.getByRole('button', { name: 'Gerar código Pix' });
    act(() => {
      generate.click();
      generate.click();
    });
    expect(generate).toBeDisabled();
    expect(generate).toHaveAttribute('aria-busy', 'true');
    // Um segundo envio do formulário que passe pelo botão (Enter) para na trava.
    fireEvent.submit(generate.closest('form') as HTMLFormElement);
    expect(calls(api, FUND_CODE)).toHaveLength(1);
    await act(async () => gate.release?.());
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    expect(generate).toBeEnabled();
    act(() => {
      retry.click();
      retry.click();
    });
    expect(calls(api, FUND_CODE)).toHaveLength(2);
    // Outro valor é outro pedido, mesmo com o anterior ainda a caminho.
    await user.click(screen.getByRole('radio', { name: /^R\$\s500$/ }));
    await user.click(generate);
    expect(calls(api, FUND_CODE)).toHaveLength(3);
    await act(async () => gate.release?.());
  });

  it('cota: os limites R$ 1 e R$ 20.000 valem (RN06)', async () => {
    const api = mockSite();
    const { user } = open();
    await user.click(await give('Lua de mel em Lisboa'));
    await user.click(screen.getByRole('radio', { name: 'Outro valor' }));
    const amount = screen.getByRole('textbox', { name: 'Valor em reais' });
    for (const [text, cents] of [
      ['1', 100],
      ['20.000', 2000000],
    ] as const) {
      await user.clear(amount);
      await user.type(amount, text);
      await user.click(screen.getByRole('button', { name: 'Gerar código Pix' }));
      await screen.findByRole('textbox', { name: 'Pix copia e cola' });
      expect(calls(api, FUND_CODE).at(-1)).toBe(`${FUND_CODE}?amountCents=${cents}`);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }
  });

  it('o copia e cola é só leitura', async () => {
    mockSite();
    const { user } = open();
    await user.click(await give('Jogo de panelas'));
    expect(await screen.findByRole('textbox', { name: 'Pix copia e cola' })).toHaveAttribute(
      'readonly',
    );
  });

  it.each([
    [429, 'RATE_LIMITED'],
    [503, 'X'],
  ])(
    '%i: voltar à aba não pede outro código, e fechar não relê a lista nem o site',
    async (status, error) => {
      const api = mockSite({ code: () => apiError({ status, body: { error } }) });
      const { user } = open();
      await user.click(await give('Jogo de panelas'));
      await screen.findByRole('alert');
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      focusManager.setFocused(undefined);
      expect(calls(api, ITEM_CODE)).toHaveLength(1);
      const before = api.mock.calls.length;
      await user.click(screen.getByRole('button', { name: 'Fechar' }));
      await act(async () => undefined);
      expect(api.mock.calls).toHaveLength(before);
    },
  );

  it('o 400 do valor mostra a faixa aceita', async () => {
    mockSite({ code: () => apiError({ status: 400, body: { error: 'Bad Request', errors: [] } }) });
    const { user } = open();
    await user.click(await give('Jogo de panelas'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Escolham um valor de R$ 1 a R$ 20.000.',
    );
  });

  it('reabrir o mesmo presente pede um código novo (nada em cache)', async () => {
    const api = mockSite();
    const { user } = open();
    for (const times of [1, 2]) {
      await user.click(await give('Jogo de panelas'));
      await screen.findByRole('textbox', { name: 'Pix copia e cola' });
      expect(calls(api, ITEM_CODE)).toHaveLength(times);
      await user.click(screen.getByRole('button', { name: 'Fechar' }));
    }
  });
});
