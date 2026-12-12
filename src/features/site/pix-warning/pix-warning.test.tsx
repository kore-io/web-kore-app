import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderAreaScreen, renderRoute } from '../../../../tests/render-route';
import {
  expectFrozen,
  FROZEN_REASON,
  FROZEN_TOAST,
  frozenError,
  withDeletion,
} from '../../../../tests/account-freeze';
import { meFor, profileUnderTest } from '../../../../tests/profile';
import {
  baseSections,
  me,
  mockSite,
  siteWith,
  withSection,
} from '../sections/section-test-fixtures';

vi.mock('../site-fonts', () => ({ loadEditorFonts: vi.fn(async () => undefined) }));

const PIX = '(19) 99876-4521';
const HELP = 'Os presentes ficam na seção Presentes; não escrevam a chave Pix aqui.';
const TWO_OWNERS = [
  { role: 'owner' as const, isMe: true },
  { role: 'owner' as const, isMe: false },
];
const save = () => screen.getByRole('button', { name: 'Salvar' });
const warning = () => screen.findByText('Este texto parece ter uma chave Pix');

function lodging(text = '') {
  return siteWith({
    sections: withSection({
      type: 'lodging',
      title: 'Hospedagem e transporte',
      content: { text },
      enabled: true,
      empty: !text,
    }),
  });
}

describe('Site › Aviso de chave Pix no texto (Agradecimento RN11; decisão 484(6))', () => {
  it('com chave no texto, o Salvar abre o aviso e não grava; os outros donos serão avisados', async () => {
    const user = userEvent.setup();
    const calls = mockSite({ site: lodging(), members: TWO_OWNERS });
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    await user.type(await screen.findByRole('textbox', { name: 'Texto' }), `Pix: ${PIX}`);
    await user.click(save());
    const title = await warning();
    const region = title.closest('[role="status"]') as HTMLElement;
    expect(region).toHaveTextContent(
      'Quem abrir o site vai ver. Para receber presentes, usem a seção Presentes. Se salvarem assim, a outra pessoa do casal será avisada.',
    );
    expect(region).toHaveTextContent('Confira: Texto.');
    expect(within(region).getByRole('button', { name: 'Editar o texto' })).toHaveFocus();
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
    // O campo aponta para o aviso.
    expect(screen.getByRole('textbox', { name: 'Texto' })).toHaveAccessibleDescription(
      expect.stringContaining('Confira: Texto.'),
    );
  });

  it('com um dono só, a versão sem a frase de quem será avisado', async () => {
    const user = userEvent.setup();
    mockSite({ site: lodging(), members: [{ role: 'owner', isMe: true }] });
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    await user.type(await screen.findByRole('textbox', { name: 'Texto' }), 'ana@exemplo.com');
    await user.click(save());
    const region = (await warning()).closest('[role="status"]') as HTMLElement;
    expect(region).toHaveTextContent(
      'Quem abrir o site vai ver. Para receber presentes, use a seção Presentes.',
    );
    expect(region).not.toHaveTextContent('será avisada');
  });

  it('Salvar assim grava com pixKeyWarningConfirmed; um toque duplo, um envio (430)', async () => {
    const user = userEvent.setup();
    const calls = mockSite({ site: lodging(), members: TWO_OWNERS });
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    await user.type(await screen.findByRole('textbox', { name: 'Texto' }), `Pix: ${PIX}`);
    await user.click(save());
    await warning();
    await user.dblClick(screen.getByRole('button', { name: 'Salvar assim' }));
    expect(await screen.findByText('Alterações salvas.')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'PUT')).toEqual([
      {
        method: 'PUT',
        path: '/v1/weddings/w1/site/sections/lodging',
        body: {
          enabled: true,
          title: 'Hospedagem e transporte',
          content: { text: `Pix: ${PIX}` },
          pixKeyWarningConfirmed: true,
        },
      },
    ]);
    expect(screen.queryByText('Este texto parece ter uma chave Pix')).not.toBeInTheDocument();
  });

  it('Editar o texto fecha o aviso e leva o foco ao campo; salvar de novo pede nova confirmação', async () => {
    const user = userEvent.setup();
    const calls = mockSite({ site: lodging(), members: TWO_OWNERS });
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    const field = await screen.findByRole('textbox', { name: 'Texto' });
    await user.type(field, `Pix: ${PIX}`);
    await user.click(save());
    await warning();
    await user.click(screen.getByRole('button', { name: 'Editar o texto' }));
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.queryByText('Este texto parece ter uma chave Pix')).not.toBeInTheDocument();
    await user.click(save());
    await warning();
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
  });

  it('Esc no aviso é Editar o texto', async () => {
    const user = userEvent.setup();
    mockSite({ site: lodging(), members: TWO_OWNERS });
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    const field = await screen.findByRole('textbox', { name: 'Texto' });
    await user.type(field, `Pix: ${PIX}`);
    await user.click(save());
    await warning();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.queryByText('Este texto parece ter uma chave Pix')).not.toBeInTheDocument();
  });

  it('tirar a chave do texto fecha o aviso; o texto sem chave grava sem a confirmação', async () => {
    const user = userEvent.setup();
    const calls = mockSite({ site: lodging(), members: TWO_OWNERS });
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    const field = await screen.findByRole('textbox', { name: 'Texto' });
    await user.type(field, `Pix: ${PIX}`);
    await user.click(save());
    await warning();
    await user.clear(field);
    await user.type(field, 'Hotel Vitória');
    expect(screen.queryByText('Este texto parece ter uma chave Pix')).not.toBeInTheDocument();
    await user.click(save());
    expect(await screen.findByText('Alterações salvas.')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'PUT')[0]?.body).toEqual({
      enabled: true,
      title: 'Hospedagem e transporte',
      content: { text: 'Hotel Vitória' },
    });
  });

  it('o título entra na conferência; vários campos, um aviso só, com todos listados', async () => {
    const user = userEvent.setup();
    const calls = mockSite({
      members: TWO_OWNERS,
      site: siteWith({
        sections: withSection({
          type: 'faq',
          title: 'FAQ',
          content: {
            items: [
              { question: 'Como ajudar?', answer: 'Sem pressa.' },
              { question: 'Tem presente?', answer: 'Sim.' },
            ],
          },
          enabled: true,
          empty: false,
        }),
      }),
    });
    renderRoute({ url: '/app/site/faq' });
    await user.clear(await screen.findByRole('textbox', { name: 'Título da seção' }));
    await user.type(screen.getByRole('textbox', { name: 'Título da seção' }), 'ana@exemplo.com');
    const answer = screen.getAllByRole('textbox', { name: 'Resposta' }).at(1) as HTMLElement;
    await user.clear(answer);
    await user.type(answer, 'Chave 529.982.247-25');
    await user.click(save());
    const region = (await warning()).closest('[role="status"]') as HTMLElement;
    expect(screen.getAllByText('Este texto parece ter uma chave Pix')).toHaveLength(1);
    expect(region).toHaveTextContent('Confira: Título da seção e Resposta (Pergunta 2).');
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
    // Editar volta ao primeiro campo apontado: o título.
    await user.click(screen.getByRole('button', { name: 'Editar o texto' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Título da seção' })).toHaveFocus(),
    );
  });

  it('Cerimônia: o título, o nome do lugar e o endereço de cada local entram, com o nome do local', async () => {
    const user = userEvent.setup();
    const calls = mockSite({
      members: TWO_OWNERS,
      site: siteWith({
        sections: withSection({
          type: 'ceremony',
          title: 'Cerimônia & Recepção',
          content: {
            venues: [
              {
                title: 'Cerimônia',
                placeName: 'Igreja',
                date: null,
                time: null,
                address: 'Rua das Flores, 120',
              },
            ],
          },
          enabled: true,
          empty: false,
        }),
      }),
    });
    renderRoute({ url: '/app/site/cerimonia-e-recepcao' });
    const address = await screen.findByRole('textbox', { name: 'Endereço' });
    await user.clear(address);
    await user.type(address, 'Pix 11.222.333/0001-81');
    await user.click(save());
    const region = (await warning()).closest('[role="status"]') as HTMLElement;
    expect(region).toHaveTextContent('Confira: Endereço (Local 1).');
    expect(address).toHaveAccessibleDescription(expect.stringContaining('Confira'));
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
  });

  it('409 nas 48 h da troca do e-mail: a mensagem com a data, e o texto não é salvo', async () => {
    const user = userEvent.setup();
    mockSite({
      site: lodging(),
      members: TWO_OWNERS,
      put: () =>
        apiError({
          status: 409,
          body: {
            statusCode: 409,
            error: 'RECENT_ACCESS_CHANGE',
            message: 'x',
            availableAt: '2026-11-13T17:00:00Z',
          },
        }),
    });
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    await user.type(await screen.findByRole('textbox', { name: 'Texto' }), `Pix: ${PIX}`);
    await user.click(save());
    await warning();
    await user.click(screen.getByRole('button', { name: 'Salvar assim' }));
    const title = await screen.findByText('Não dá para salvar este texto agora');
    expect(title.closest('[role="status"]')).toHaveTextContent(
      'Por segurança, um texto com chave Pix só pode ser salvo a partir de 13 de nov. às 14h. Para salvar antes, tire a chave do texto.',
    );
    expect(screen.queryByText('Alterações salvas.')).not.toBeInTheDocument();
  });

  it('o aviso é acessível', async () => {
    const user = userEvent.setup();
    mockSite({ site: lodging(), members: TWO_OWNERS });
    const { container } = renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    await user.type(await screen.findByRole('textbox', { name: 'Texto' }), `Pix: ${PIX}`);
    await user.click(save());
    await warning();
    await expectNoA11yViolations({ container });
  });
});

describe('Site › Ajuda fixa da chave Pix nas seções de texto (RN11)', () => {
  it.each([
    'nossa-historia',
    'hospedagem-e-transporte',
    'dress-code',
    'faq',
    'cerimonia-e-recepcao',
  ])('%s: a ajuda fixa aparece', async (slug) => {
    mockSite({ site: siteWith({ sections: baseSections }), members: TWO_OWNERS });
    renderRoute({ url: `/app/site/${slug}` });
    expect(await screen.findByText(HELP)).toBeInTheDocument();
  });

  it('a ajuda da cerimonialista usa a segunda pessoa do singular', async () => {
    profileUnderTest.current = 'planner';
    mockSite({ site: lodging(), members: TWO_OWNERS });
    renderAreaScreen({ url: '/app/site/hospedagem-e-transporte' });
    expect(
      await screen.findByText(
        'Os presentes ficam na seção Presentes; não escreva a chave Pix aqui.',
      ),
    ).toBeInTheDocument();
  });

  it('o aviso da cerimonialista: a segunda pessoa do singular e o casal será avisado', async () => {
    const user = userEvent.setup();
    profileUnderTest.current = 'planner';
    mockSite({ site: lodging(), members: TWO_OWNERS });
    renderAreaScreen({ url: '/app/site/hospedagem-e-transporte' });
    await user.type(await screen.findByRole('textbox', { name: 'Texto' }), `Pix: ${PIX}`);
    await user.click(save());
    const region = (await warning()).closest('[role="status"]') as HTMLElement;
    expect(region).toHaveTextContent(
      'Quem abrir o site vai ver. Para receber presentes, o casal usa a seção Presentes. Se salvar assim, o casal será avisado.',
    );
    expect(region).not.toHaveTextContent('usem a seção Presentes');
  });

  it('Contagem regressiva não tem texto livre, então não tem a ajuda', async () => {
    mockSite({ site: siteWith({ sections: baseSections }), members: TWO_OWNERS });
    renderRoute({ url: '/app/site/contagem-regressiva' });
    await screen.findByRole('switch', { name: 'Mostrar a contagem no site' });
    expect(screen.queryByText(HELP)).not.toBeInTheDocument();
  });
});

describe('Site › Aviso de chave Pix no Agradecimento', () => {
  function mockThankYou({
    patch,
    meBody = () => meFor(me),
  }: { patch?: () => Response; meBody?: () => object } = {}) {
    const bodies: unknown[] = [];
    mockApi(({ method, path, body }) => {
      if (path === '/v1/me') return Response.json(meBody());
      if (path === '/v1/weddings/w1/memberships') {
        return Response.json({
          members: TWO_OWNERS.map((member, index) => ({
            ...member,
            id: `m${index}`,
            name: `Pessoa ${index}`,
            since: '2026-01-01T00:00:00Z',
          })),
          pendingInvitations: [],
        });
      }
      if (path === '/v1/weddings/w1/site' && method === 'PATCH') {
        bodies.push(body);
        if (patch) return patch();
        return Response.json({
          ...siteWith(),
          ...(body as object),
          thankYouMessage: (body as { thankYouMessage: string }).thankYouMessage,
        });
      }
      if (path === '/v1/weddings/w1/site')
        return Response.json({ ...siteWith(), thankYouMessage: null });
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    return bodies;
  }

  it('Salvar assim manda pixKeyWarningConfirmed; sem chave, o PATCH não leva o campo', async () => {
    const user = userEvent.setup();
    const bodies = mockThankYou();
    renderRoute({ url: '/app/site/agradecimento' });
    const field = await screen.findByRole('textbox', { name: 'Mensagem de agradecimento' });
    await user.type(field, `Pix: ${PIX}`);
    await user.click(save());
    const region = (await warning()).closest('[role="status"]') as HTMLElement;
    expect(region).toHaveTextContent('Confira: Mensagem de agradecimento.');
    expect(bodies).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Salvar assim' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({ thankYouMessage: `Pix: ${PIX}`, pixKeyWarningConfirmed: true });
  });

  it('texto sem chave grava direto, sem o aviso', async () => {
    const user = userEvent.setup();
    const bodies = mockThankYou();
    renderRoute({ url: '/app/site/agradecimento' });
    await user.type(
      await screen.findByRole('textbox', { name: 'Mensagem de agradecimento' }),
      'Obrigada por vir!',
    );
    await user.click(save());
    await waitFor(() => expect(bodies).toEqual([{ thankYouMessage: 'Obrigada por vir!' }]));
    expect(screen.queryByText('Este texto parece ter uma chave Pix')).not.toBeInTheDocument();
  });

  it('com a exclusão da conta: o Salvar assim congela; sem a chave, o texto salva (Conta RN09)', async () => {
    const user = userEvent.setup();
    const bodies = mockThankYou({ meBody: () => withDeletion(meFor(me)) });
    renderRoute({ url: '/app/site/agradecimento' });
    const field = await screen.findByRole('textbox', { name: 'Mensagem de agradecimento' });
    await user.type(field, `Pix: ${PIX}`);
    await user.click(save());
    await warning();
    expectFrozen(screen.getByRole('button', { name: 'Salvar assim' }));
    expect(bodies).toHaveLength(0);
    await user.clear(field);
    await user.type(field, 'Obrigada por vir!');
    await user.click(save());
    await waitFor(() => expect(bodies).toEqual([{ thankYouMessage: 'Obrigada por vir!' }]));
  });

  it('a corrida: o 409 mostra o Toast com a data e congela o Salvar assim', async () => {
    const user = userEvent.setup();
    let current: object = meFor(me);
    mockThankYou({
      meBody: () => current,
      patch: () => {
        current = withDeletion(meFor(me));
        return frozenError();
      },
    });
    renderRoute({ url: '/app/site/agradecimento' });
    await user.type(
      await screen.findByRole('textbox', { name: 'Mensagem de agradecimento' }),
      `Pix: ${PIX}`,
    );
    await user.click(save());
    await warning();
    await user.click(screen.getByRole('button', { name: 'Salvar assim' }));
    expect(await screen.findByText(FROZEN_TOAST)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Salvar assim' })).toHaveAccessibleDescription(
        FROZEN_REASON,
      ),
    );
  });

  it('409 das 48 h no Agradecimento: a mensagem própria', async () => {
    const user = userEvent.setup();
    mockThankYou({
      patch: () =>
        apiError({
          status: 409,
          body: {
            statusCode: 409,
            error: 'RECENT_ACCESS_CHANGE',
            message: 'x',
            availableAt: '2026-11-13T17:00:00Z',
          },
        }),
    });
    renderRoute({ url: '/app/site/agradecimento' });
    await user.type(
      await screen.findByRole('textbox', { name: 'Mensagem de agradecimento' }),
      `Pix: ${PIX}`,
    );
    await user.click(save());
    await warning();
    await user.click(screen.getByRole('button', { name: 'Salvar assim' }));
    expect(await screen.findByText('Não dá para salvar este texto agora')).toBeInTheDocument();
  });
});

describe('Site › Aviso de chave Pix na Pergunta de música (decisão 484(16))', () => {
  function mockSong({ meBody = meFor(me) }: { meBody?: object } = {}) {
    const bodies: unknown[] = [];
    mockApi(({ method, path, body }) => {
      if (path === '/v1/me') return Response.json(meBody);
      if (path === '/v1/weddings/w1/memberships') {
        return Response.json({ members: [], pendingInvitations: [] });
      }
      if (path === '/v1/weddings/w1/site/song-question' && method === 'PUT') {
        bodies.push(body);
        return Response.json({ enabled: true, text: (body as { text: string }).text });
      }
      if (path === '/v1/weddings/w1/site') {
        return Response.json({
          ...siteWith(),
          songQuestion: { enabled: true, text: 'Que música?' },
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    return bodies;
  }

  async function typeKey(user: ReturnType<typeof userEvent.setup>) {
    const field = await screen.findByRole('textbox', { name: 'Texto da pergunta' });
    await user.clear(field);
    await user.type(field, `Pix ${PIX}`);
    await user.click(save());
    return field;
  }

  it('avisa antes de gravar; o Salvar assim leva pixKeyWarningConfirmed', async () => {
    const user = userEvent.setup();
    const bodies = mockSong();
    renderRoute({ url: '/app/site/pergunta-de-musica' });
    const field = await typeKey(user);
    const region = (await warning()).closest('[role="status"]') as HTMLElement;
    expect(region).toHaveTextContent('Confira: Texto da pergunta.');
    expect(field).toHaveAccessibleDescription(expect.stringContaining(HELP));
    expect(bodies).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Salvar assim' }));
    await waitFor(() =>
      expect(bodies).toEqual([{ enabled: true, text: `Pix ${PIX}`, pixKeyWarningConfirmed: true }]),
    );
  });

  it('com a exclusão da conta, o Salvar assim congela e nada é gravado (Conta RN09)', async () => {
    const user = userEvent.setup();
    const bodies = mockSong({ meBody: withDeletion(meFor(me)) });
    renderRoute({ url: '/app/site/pergunta-de-musica' });
    await typeKey(user);
    await warning();
    expectFrozen(screen.getByRole('button', { name: 'Salvar assim' }));
    expect(bodies).toHaveLength(0);
  });
});

// A lista de seções do fixture não muda o que os testes acima leem.
void baseSections;
