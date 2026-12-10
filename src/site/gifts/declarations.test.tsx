import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { apiError, mockApi } from '../../../tests/render-route';
import { SiteApp } from '../site-app';
import '../i18n';

vi.mock('../fonts', () => ({ loadSiteFonts: vi.fn(async () => undefined) }));

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:qr');
  URL.revokeObjectURL = vi.fn();
  window.localStorage.clear();
});

const SITE_PATH = '/v1/sites/ana-e-marcos';
const LIST_PATH = `${SITE_PATH}/gifts`;

const SITE = {
  slug: 'ana-e-marcos',
  names: 'Ana & Marcos',
  eventDate: '2026-11-14',
  city: 'Campinas',
  state: 'SP',
  timezone: 'America/Sao_Paulo',
  cover: null,
  contact: null,
  plannerCredit: null,
  viewer: { kind: 'party', party: { name: 'Família Rocha' }, preview: null },
  appearance: {
    fontPairKey: 'classico',
    primaryColor: '#2F4B6E',
    primaryForeground: '#FFFFFF',
    accentColor: '#C9A66B',
    backgroundMode: 'light',
  },
  sections: [{ type: 'gifts', title: 'Presentes', content: { state: 'available' } }],
};

const SIGNERS = [
  { id: 'c1', name: 'Bruno Rocha' },
  { id: 'c2', name: 'Carla Rocha' },
];

interface Mine {
  id: string;
  amountCents: number;
  createdAt: string;
}

const gifts = (mine: { item?: Mine | null; fund?: Mine | null }) => ({
  state: 'available',
  signers: SIGNERS,
  items: [
    {
      id: 'g1',
      kind: 'item',
      title: 'Jogo de panelas',
      description: null,
      image: null,
      amountCents: 45000,
      suggestedAmountsCents: null,
      myDeclaration: mine.item ?? null,
    },
    {
      id: 'g2',
      kind: 'fund',
      title: 'Lua de mel em Lisboa',
      description: null,
      image: null,
      amountCents: null,
      suggestedAmountsCents: [10000, 50000],
      myDeclaration: mine.fund ?? null,
    },
  ],
});

interface Sent {
  key: string | undefined;
  body: { signedByGuestId: string; amountCents: number; message?: string };
}

/** Um servidor de mentira: guarda os avisos de cada presente, e o Desfazer tira o último. */
function mockSite({
  history = {},
  declare,
  withdraw,
  list,
  timezone = SITE.timezone,
}: {
  timezone?: string;
  history?: { g1?: Mine[]; g2?: Mine[] };
  declare?: () => Response | Promise<Response> | undefined;
  withdraw?: () => Response | Promise<Response> | undefined;
  list?: () => Response | undefined;
} = {}) {
  const saved = { g1: [...(history.g1 ?? [])], g2: [...(history.g2 ?? [])] };
  const sent: Sent[] = [];
  const undone: string[] = [];
  let count = 0;
  const api = mockApi(({ method, path, body }) => {
    if (path === SITE_PATH) return Response.json({ ...SITE, timezone });
    if (path === LIST_PATH)
      return (
        list?.() ??
        Response.json(gifts({ item: saved.g1.at(-1) ?? null, fund: saved.g2.at(-1) ?? null }))
      );
    if (path.includes('/pix-code'))
      return Response.json({
        amountCents: 45000,
        holderName: 'Ana Beatriz Moreira',
        copyPaste: '00020126',
        qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      });
    const declared = /gifts\/(g\d)\/declarations$/.exec(path);
    if (method === 'POST' && declared) {
      const giftId = declared[1] as 'g1' | 'g2';
      const data = body as Sent['body'];
      const headers = api.mock.calls.at(-1)?.[1]?.headers as Record<string, string>;
      sent.push({ key: headers['Idempotency-Key'], body: data });
      const refused = declare?.();
      if (refused) return refused;
      count += 1;
      const mine = {
        id: `d${count}`,
        amountCents: data.amountCents,
        createdAt: '2026-10-01T15:00:00Z',
      };
      saved[giftId].push(mine);
      return Response.json(
        {
          ...mine,
          giftId,
          signedByGuestId: data.signedByGuestId,
          message: data.message ?? null,
          giftTitle: giftId === 'g1' ? 'Jogo de panelas' : 'Lua de mel em Lisboa',
        },
        { status: 201 },
      );
    }
    const removed = /gift-declarations\/(\w+)$/.exec(path);
    if (method === 'DELETE' && removed) {
      undone.push(removed[1] ?? '');
      const refused = withdraw?.();
      if (refused) return refused;
      for (const key of ['g1', 'g2'] as const)
        saved[key] = saved[key].filter((one) => one.id !== removed[1]);
      return new Response(null, { status: 204 });
    }
    return apiError({ status: 404, body: { error: 'X' } });
  });
  const reads = (path: string) =>
    api.mock.calls.filter(([input]) => new URL(String(input)).pathname === path).length;
  return { sent, undone, reads };
}

async function open({ title = 'Jogo de panelas' }: { title?: string } = {}) {
  const user = userEvent.setup();
  const view = render(
    <StrictMode>
      <SiteApp pathname="/ana-e-marcos" search="" />
    </StrictMode>,
  );
  await user.click(await screen.findByRole('button', { name: `Dar presente: ${title}` }));
  const dialog = within(screen.getByRole('dialog'));
  const step = () => within(dialog.getByRole('form', { name: '3. Contem para o casal' }));
  const amount = () => step().getByRole('textbox', { name: 'Valor do Pix' });
  const message = () => step().getByRole('textbox', { name: 'Mensagem (opcional)' });
  const send = () => user.click(step().getByRole('button', { name: 'Já fiz o Pix' }));
  const sign = (name = 'Carla') => user.click(step().getByRole('radio', { name }));
  const done = () => dialog.findByRole('heading', { name: 'Avisamos o casal.' });
  const undo = () => user.click(dialog.getByRole('button', { name: 'Desfazer' }));
  return { user, dialog, step, amount, message, send, sign, done, undo, ...view };
}

const mine = (over: Partial<Mine> = {}): Mine => ({
  id: 'a1',
  amountCents: 20000,
  createdAt: '2026-09-28T01:30:00Z',
  ...over,
});

describe('Site do casal › Dar presente, passo 3 (Presentes informados RN03 a RN05 e RN15)', () => {
  it('no item o valor já vem; envia com a chave, mostra o resumo sem a mensagem vazia e relê a lista', async () => {
    const api = mockSite();
    const view = await open();
    expect(view.amount()).toHaveValue('450');
    expect(view.step().getByRole('radio', { name: 'Carla' })).not.toBeChecked();
    expect(view.step().getByText('O casal vê quem assinou.')).toBeInTheDocument();
    expect(view.step().getByText('0/500')).toBeInTheDocument();
    expect(view.dialog.queryByText(/Entre pelo link do seu convite/)).not.toBeInTheDocument();
    await expectNoA11yViolations({ container: view.container });
    const before = api.reads(LIST_PATH);

    await view.sign();
    await view.send();
    expect(await view.done()).toHaveFocus();
    expect(api.sent).toEqual([
      { key: expect.any(String), body: { signedByGuestId: 'c2', amountCents: 45000 } },
    ]);
    const summary = view.dialog.getAllByRole('term').map((term) => term.textContent);
    expect(summary).toEqual(['Presente', 'Valor informado', 'Quem assina']);
    expect(view.dialog.getByText('Carla Rocha')).toBeInTheDocument();
    expect(
      view.dialog.getByText('O casal vê o presente como informado e confere no extrato.'),
    ).toBeInTheDocument();
    expect(view.dialog.queryByRole('form')).not.toBeInTheDocument();
    await waitFor(() => expect(api.reads(LIST_PATH)).toBeGreaterThan(before));
    await expectNoA11yViolations({ container: view.container });
  });

  it('na cota o valor segue o passo 1 até o grupo escrever o seu (431(4))', async () => {
    mockSite();
    const view = await open({ title: 'Lua de mel em Lisboa' });
    expect(view.amount()).toHaveValue('');
    await view.user.click(view.dialog.getByRole('radio', { name: /500/ }));
    expect(view.amount()).toHaveValue('500');
    await view.user.click(view.dialog.getByRole('radio', { name: 'Outro valor' }));
    await view.user.type(view.dialog.getByRole('textbox', { name: 'Valor em reais' }), '150,50');
    expect(view.amount()).toHaveValue('150,50');
    await view.user.clear(view.amount());
    await view.user.type(view.amount(), '300');
    await view.user.click(view.dialog.getByRole('radio', { name: /100/ }));
    expect(view.amount()).toHaveValue('300');
  });

  it('o que falta aparece no campo, com o foco no primeiro, e nada é enviado', async () => {
    const api = mockSite();
    const view = await open({ title: 'Lua de mel em Lisboa' });
    await view.send();
    expect(view.step().getByText('Escolham quem assina o presente.')).toBeInTheDocument();
    expect(view.step().getByText('Informem o valor.')).toBeInTheDocument();
    expect(view.step().getByRole('radio', { name: 'Bruno' })).toHaveFocus();
    await view.sign();
    await view.user.type(view.amount(), '0,50');
    await view.send();
    expect(view.step().getByText('Escolham um valor de R$ 1 a R$ 20.000.')).toBeInTheDocument();
    expect(view.amount()).toHaveFocus();
    await view.user.clear(view.amount());
    await view.user.type(view.amount(), '20.000');
    await view.user.click(view.message());
    await view.user.paste('a'.repeat(501));
    await view.send();
    expect(view.step().getByText('A mensagem passa de 500 caracteres.')).toBeInTheDocument();
    expect(view.step().getByText('501/500')).toBeInTheDocument();
    expect(view.message()).toHaveFocus();
    expect(api.sent).toEqual([]);
    await expectNoA11yViolations({ container: view.container });
  });

  it('a mensagem vai sem as pontas e aparece no resumo', async () => {
    const api = mockSite();
    const view = await open();
    await view.sign();
    await view.user.type(view.message(), '  Aproveitem muito!  ');
    await view.send();
    await view.done();
    expect(api.sent[0]?.body.message).toBe('Aproveitem muito!');
    expect(view.dialog.getAllByRole('definition').at(-1)).toHaveTextContent('Aproveitem muito!');
    expect(view.dialog.getAllByRole('term').at(-1)).toHaveTextContent('Mensagem');
  });

  it('enviar, desfazer e enviar igual: o formulário volta e o novo envio leva chave nova (431(5))', async () => {
    const api = mockSite();
    const view = await open();
    await view.sign();
    await view.user.type(view.message(), 'Aproveitem!');
    await view.send();
    await view.done();
    await view.undo();
    expect(await view.dialog.findByText('Aviso desfeito.')).toHaveFocus();
    expect(view.message()).toHaveValue('Aproveitem!');
    expect(view.step().getByRole('radio', { name: 'Carla' })).toBeChecked();
    expect(view.amount()).toHaveValue('450');
    expect(view.dialog.queryByText(/Vocês informaram/)).not.toBeInTheDocument();
    await view.send();
    await view.done();
    expect(view.dialog.queryByText('Aviso desfeito.')).not.toBeInTheDocument();
    expect(api.undone).toEqual(['d1']);
    expect(api.sent[1]?.body).toEqual(api.sent[0]?.body);
    expect(api.sent[1]?.key).not.toBe(api.sent[0]?.key);
  });

  it('depois de uma falha, o mesmo envio repete a chave, também reabrindo o modal; mudar troca', async () => {
    let fail = true;
    const api = mockSite({
      declare: () => (fail ? apiError({ status: 500, body: { error: 'X' } }) : undefined),
    });
    const view = await open();
    await view.sign();
    await view.send();
    expect(await view.dialog.findByRole('alert')).toHaveTextContent(
      'Não foi possível enviar. Confiram a conexão e tentem de novo. O que vocês escreveram continua na tela.',
    );
    await view.send();
    await waitFor(() => expect(api.sent).toHaveLength(2));
    await view.user.click(view.dialog.getByRole('button', { name: 'Fechar' }));
    await view.user.click(screen.getByRole('button', { name: 'Dar presente: Jogo de panelas' }));
    const again = within(screen.getByRole('dialog'));
    // Quem assinou só é lembrado depois de gravar.
    await view.user.click(again.getByRole('radio', { name: 'Carla' }));
    await view.user.click(again.getByRole('button', { name: 'Já fiz o Pix' }));
    await waitFor(() => expect(api.sent).toHaveLength(3));
    fail = false;
    await view.user.type(again.getByRole('textbox', { name: 'Mensagem (opcional)' }), 'Oi');
    await view.user.click(again.getByRole('button', { name: 'Já fiz o Pix' }));
    await again.findByRole('heading', { name: 'Avisamos o casal.' });
    expect(new Set(api.sent.slice(0, 3).map((one) => one.key)).size).toBe(1);
    expect(api.sent[3]?.key).not.toBe(api.sent[0]?.key);
  });

  it('um clique, um pedido: duplo clique no Já fiz o Pix e no Desfazer (430)', async () => {
    const gate: { release?: () => void } = {};
    const wait = (response: () => Response) =>
      new Promise<Response>((resolve) => {
        gate.release = () => resolve(response());
      });
    const api = mockSite({
      declare: () => wait(() => apiError({ status: 500, body: { error: 'X' } })),
      withdraw: () => wait(() => new Response(null, { status: 204 })),
      history: { g1: [mine()] },
    });
    const view = await open();
    await view.sign();
    const button = view.step().getByRole('button', { name: 'Já fiz o Pix' });
    act(() => {
      button.click();
      button.click();
    });
    expect(button).toBeDisabled();
    expect(api.sent).toHaveLength(1);
    await act(async () => gate.release?.());
    const link = view.dialog.getByRole('button', { name: 'Desfazer' });
    act(() => {
      link.click();
      link.click();
    });
    expect(link).toBeDisabled();
    expect(api.undone).toEqual(['a1']);
    await act(async () => gate.release?.());
  });

  it.each([
    [
      404,
      'GIFT_NOT_FOUND',
      'Este presente saiu da lista, e o aviso não foi enviado. Se vocês já fizeram o Pix, falem com o casal.',
    ],
    [
      409,
      'PIX_KEY_UNAVAILABLE',
      'A lista de presentes não está disponível agora, e o aviso não foi enviado. Se vocês já fizeram o Pix, falem com o casal.',
    ],
    [
      409,
      'SITE_EXPIRED',
      'Este site não está mais disponível, e o aviso não foi enviado. Se vocês já fizeram o Pix, falem com o casal.',
    ],
    [
      423,
      'SITE_UNAVAILABLE',
      'Este site não está mais disponível, e o aviso não foi enviado. Se vocês já fizeram o Pix, falem com o casal.',
    ],
    [401, 'PARTY_SESSION_INVALID', 'Este link não funciona mais. Peça um novo link ao casal.'],
    [
      429,
      'RATE_LIMITED',
      'Este grupo informou muitos presentes seguidos. Tentem de novo mais tarde. O que vocês escreveram continua na tela.',
    ],
  ])('o envio com %i %s avisa no modal e mantém o que foi escrito', async (status, error, text) => {
    mockSite({ declare: () => apiError({ status, body: { error } }) });
    const view = await open();
    await view.sign();
    await view.user.type(view.message(), 'Oi');
    await view.send();
    expect(await view.dialog.findByText(text)).toHaveAttribute('role', 'alert');
    expect(view.message()).toHaveValue('Oi');
  });

  it('SIGNER_INVALID marca o campo e relê os nomes', async () => {
    const api = mockSite({
      declare: () =>
        apiError({
          status: 400,
          body: {
            error: 'VALIDATION_ERROR',
            errors: [{ path: 'signedByGuestId', code: 'SIGNER_INVALID' }],
          },
        }),
    });
    const view = await open();
    await view.sign();
    const before = api.reads(LIST_PATH);
    await view.send();
    expect(
      await view.dialog.findByText('Este nome não está mais no grupo. Escolham outro.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(api.reads(LIST_PATH)).toBeGreaterThan(before));
  });

  it('ao reabrir, a linha do último aviso no fuso do casamento; o Desfazer mostra o anterior', async () => {
    const api = mockSite({
      history: { g1: [mine({ id: 'a0', amountCents: 10000 }), mine()] },
    });
    const view = await open();
    expect(view.dialog.getByText(/Vocês informaram/)).toHaveTextContent(
      'Vocês informaram R$ 200 em 27/09 · Desfazer',
    );
    expect(view.amount()).toHaveValue('450');
    expect(view.message()).toHaveValue('');
    await view.undo();
    expect(await view.dialog.findByText('Aviso desfeito.')).toBeInTheDocument();
    await waitFor(() =>
      expect(view.dialog.getByText(/Vocês informaram/)).toHaveTextContent('R$ 100'),
    );
    expect(api.undone).toEqual(['a1']);
  });

  it.each([
    [401, 'PARTY_SESSION_INVALID', 'Este link não funciona mais. Peça um novo link ao casal.'],
    [404, 'DECLARATION_NOT_FOUND', 'Este aviso já foi desfeito, ou o presente saiu da lista.'],
    [
      409,
      'PIX_KEY_UNAVAILABLE',
      'A lista de presentes não está disponível agora, e o aviso não foi desfeito. Falem com o casal.',
    ],
    [
      409,
      'SITE_EXPIRED',
      'Este site não está mais disponível, e o aviso não foi desfeito. Falem com o casal.',
    ],
    [
      423,
      'SITE_UNAVAILABLE',
      'Este site não está mais disponível, e o aviso não foi desfeito. Falem com o casal.',
    ],
    [429, 'RATE_LIMITED', 'Muitos pedidos seguidos. Esperem um minuto e tentem de novo.'],
    [500, 'X', 'Não foi possível desfazer. Confiram a conexão e tentem de novo.'],
  ])('o Desfazer com %i %s avisa no modal', async (status, error, text) => {
    mockSite({
      history: { g1: [mine()] },
      withdraw: () => apiError({ status, body: { error } }),
    });
    const view = await open();
    await view.undo();
    expect(await view.dialog.findByRole('alert')).toHaveTextContent(text);
  });

  it('a lista que falha ao reler não leva o modal aberto', async () => {
    let broken = false;
    const api = mockSite({
      list: () => (broken ? apiError({ status: 500, body: { error: 'X' } }) : undefined),
    });
    const view = await open();
    broken = true;
    await view.sign();
    const before = api.reads(LIST_PATH);
    await view.send();
    await view.done();
    await waitFor(() => expect(api.reads(LIST_PATH)).toBeGreaterThan(before));
    await act(async () => undefined);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(view.dialog.getByRole('heading', { name: 'Avisamos o casal.' })).toBeInTheDocument();
  });

  it('a seção que some com o modal aberto fica até fechar, e então sai', async () => {
    let gone = false;
    mockSite({
      list: () =>
        gone ? apiError({ status: 404, body: { error: 'SECTION_UNAVAILABLE' } }) : undefined,
    });
    const view = await open();
    gone = true;
    await view.sign();
    await view.send();
    await view.done();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await view.user.click(view.dialog.getByRole('button', { name: 'Fechar' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Dar presente/ })).not.toBeInTheDocument(),
    );
  });

  it('quem respondeu o convite neste aparelho já vem marcado', async () => {
    window.localStorage.setItem('kore.rsvpSigner.p1', 'c1');
    mockSite();
    const view = await open();
    expect(view.step().getByRole('radio', { name: 'Bruno' })).toBeChecked();
  });
});

describe('Site do casal › Dar presente, passo 3: bordas (decisões 431 e 433)', () => {
  const REMEMBERED = 'kore.giftSigner.ana-e-marcos';

  it('a data do aviso é a do fuso do casamento, e não a do aparelho (431(6))', async () => {
    // 03:30Z: ainda dia 27 em Manaus; já dia 28 em São Paulo e em UTC.
    mockSite({
      timezone: 'America/Manaus',
      history: { g1: [mine({ createdAt: '2026-09-28T03:30:00Z' })] },
    });
    const view = await open();
    expect(view.dialog.getByText(/Vocês informaram/)).toHaveTextContent('em 27/09');
  });

  it('R$ 1 exato é aceito, e o contador não conta as pontas em branco', async () => {
    const api = mockSite();
    const view = await open();
    await view.sign();
    await view.user.clear(view.amount());
    await view.user.type(view.amount(), '1');
    await view.user.type(view.message(), '  Oi  ');
    expect(view.step().getByText('2/500')).toBeInTheDocument();
    await view.send();
    await view.done();
    expect(api.sent[0]?.body.amountCents).toBe(100);
  });

  it('quem saiu do grupo deixa de estar marcado, e o envio pede outro nome', async () => {
    let left = false;
    const api = mockSite({
      list: () =>
        left ? Response.json({ ...gifts({}), signers: SIGNERS.slice(0, 1) }) : undefined,
      declare: () => {
        left = true;
        return apiError({
          status: 400,
          body: {
            error: 'VALIDATION_ERROR',
            errors: [{ path: 'signedByGuestId', code: 'SIGNER_INVALID' }],
          },
        });
      },
    });
    const view = await open();
    await view.sign();
    await view.send();
    await waitFor(() =>
      expect(view.step().queryByRole('radio', { name: 'Carla' })).not.toBeInTheDocument(),
    );
    await view.send();
    expect(await view.dialog.findByText('Escolham quem assina o presente.')).toBeInTheDocument();
    expect(api.sent).toHaveLength(1);
  });

  it('lembra quem assinou da última vez neste aparelho', async () => {
    mockSite();
    const view = await open();
    await view.sign();
    await view.send();
    await view.done();
    expect(window.localStorage.getItem(REMEMBERED)).toBe('c2');
  });

  it('quem foi lembrado e saiu do grupo dá lugar a quem respondeu o convite', async () => {
    window.localStorage.setItem(REMEMBERED, 'saiu');
    window.localStorage.setItem('kore.rsvpSigner.p1', 'c1');
    mockSite();
    const view = await open();
    expect(view.step().getByRole('radio', { name: 'Bruno' })).toBeChecked();
  });

  it('o aviso desfeito sai da tela mesmo que a lista relida ainda o traga', async () => {
    mockSite({ history: { g1: [mine()] }, list: () => Response.json(gifts({ item: mine() })) });
    const view = await open();
    await view.undo();
    expect(await view.dialog.findByText('Aviso desfeito.')).toBeInTheDocument();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(view.dialog.queryByText(/Vocês informaram/)).not.toBeInTheDocument();
  });

  it('o Desfazer de um aviso que já saiu relê a lista', async () => {
    const api = mockSite({
      history: { g1: [mine()] },
      withdraw: () => apiError({ status: 404, body: { error: 'DECLARATION_NOT_FOUND' } }),
    });
    const view = await open();
    const before = api.reads(LIST_PATH);
    await view.undo();
    await waitFor(() => expect(api.reads(LIST_PATH)).toBeGreaterThan(before));
  });

  it('com o site fora do ar no envio, fechar relê o site', async () => {
    const api = mockSite({
      declare: () => apiError({ status: 423, body: { error: 'SITE_UNAVAILABLE' } }),
    });
    const view = await open();
    await view.sign();
    await view.send();
    await view.dialog.findByRole('alert');
    const before = api.reads(SITE_PATH);
    await view.user.click(view.dialog.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(api.reads(SITE_PATH)).toBeGreaterThan(before));
  });
});
