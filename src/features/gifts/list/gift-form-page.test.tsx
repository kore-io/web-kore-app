import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { GiftResponse } from '../../../shared/api/generated/model';
import { coupleMe, gift, plannerMe, siteStub } from './gifts-test-fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

interface Setup {
  me?: Record<string, unknown>;
  list?: GiftResponse[];
  save?: (req: { method: string; path: string; body: unknown }) => Response | Promise<Response>;
}

function setup({ me = coupleMe(), list = [], save }: Setup = {}) {
  const writes: Array<{ method: string; path: string; body: unknown }> = [];
  mockApi((req) => {
    const { method, path } = req;
    if (path === '/v1/me') return Response.json(me);
    if (path.startsWith('/v1/me/notifications/unread-count')) {
      return Response.json({ unreadCount: 0 });
    }
    if (path === '/v1/weddings/w1/site') return Response.json(siteStub);
    if (path === '/v1/weddings/w1/gifts' && method === 'GET') {
      return Response.json({ data: list, limit: 100, count: list.length });
    }
    if (
      /^\/v1\/weddings\/w1\/gifts(\/[^/]+)?$/.test(path) &&
      (method === 'POST' || method === 'PATCH')
    ) {
      writes.push(req);
      return save ? save(req) : Response.json(gift({ id: 'new', title: 'x' }));
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { writes };
}

const panelas = gift({
  id: 'g1',
  title: 'Jogo de panelas',
  description: 'Para a cozinha nova.',
  amountCents: 45050,
  image: { id: 'i1', url: 'u', thumbUrl: 'https://img/t.jpg', width: 1, height: 1 },
});
const lua = gift({
  id: 'g2',
  title: 'Lua de mel em Lisboa',
  kind: 'fund',
  amountCents: null,
  suggestedAmountsCents: [10000, 50000],
});

const NEW = '/app/presentes/novo';

describe('Presentes › Adicionar e editar presente (G2 RN01 a RN05; decisões 375, 379, 396 e 398)', () => {
  it('Adicionar presente: o título da página, o item como padrão, os campos e o axe', async () => {
    setup();
    const { container } = renderRoute({ url: NEW });
    expect(
      await screen.findByRole('heading', { name: 'Adicionar presente', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Item' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Cota' })).not.toBeChecked();
    expect(screen.getByLabelText('Título')).toHaveAttribute('placeholder', 'Jogo de panelas');
    expect(screen.getByLabelText('Descrição (opcional)')).toBeInTheDocument();
    expect(screen.getByText('0/500')).toBeInTheDocument();
    expect(screen.getByText('Imagem (opcional)')).toBeInTheDocument();
    expect(screen.getByText('Arrastem uma foto ou cliquem para escolher')).toBeInTheDocument();
    expect(screen.getByText('JPG ou PNG.')).toBeInTheDocument();
    expect(screen.getByLabelText('Valor')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/app/presentes');
    await expectNoA11yViolations({ container });
  });

  it('cria o item: o valor em centavos, a descrição vazia nula, o Toast e a volta à lista', async () => {
    const user = userEvent.setup();
    const { writes } = setup();
    const { router } = renderRoute({ url: NEW });
    await user.type(await screen.findByLabelText('Título'), '  Jogo de panelas ');
    await user.type(screen.getByLabelText('Valor'), '450');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes'));
    expect(writes).toEqual([
      {
        method: 'POST',
        path: '/v1/weddings/w1/gifts',
        body: {
          kind: 'item',
          title: 'Jogo de panelas',
          description: null,
          imageId: null,
          amountCents: 45000,
          suggestedAmountsCents: null,
        },
      },
    ]);
    expect(await screen.findByText('Presente adicionado.')).toBeInTheDocument();
  });

  it('o Salvar manda um pedido só, mesmo com dois cliques antes de o botão desabilitar', async () => {
    const user = userEvent.setup();
    const { writes } = setup({ save: () => new Promise<Response>(() => undefined) });
    renderRoute({ url: NEW });
    await user.type(await screen.findByLabelText('Título'), 'Jogo de panelas');
    await user.type(screen.getByLabelText('Valor'), '450');
    const save = screen.getByRole('button', { name: 'Salvar' });
    act(() => {
      save.click();
      save.click();
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes).toHaveLength(1);
  });

  it('os erros por campo, sem chamar a API: título, valor e descrição, na voz do casal', async () => {
    const user = userEvent.setup();
    const { writes } = setup();
    renderRoute({ url: NEW });
    await user.click(await screen.findByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informem o título.')).toBeInTheDocument();
    expect(screen.getByText('Informem o valor.')).toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toBeInvalid();

    await user.type(screen.getByLabelText('Valor'), '20.000,01');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Usem um valor de R$ 1 a R$ 20.000.')).toBeInTheDocument();
    expect(writes).toEqual([]);

    // Corrigir o campo tira o erro dele.
    await user.clear(screen.getByLabelText('Valor'));
    await user.type(screen.getByLabelText('Valor'), '1');
    expect(screen.queryByText('Usem um valor de R$ 1 a R$ 20.000.')).not.toBeInTheDocument();
  });

  it('a cerimonialista lê as mesmas frases no singular', async () => {
    const user = userEvent.setup();
    setup({ me: plannerMe() });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes/novo' });
    await user.click(await screen.findByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informe o título.')).toBeInTheDocument();
    expect(screen.getByText('Informe o valor.')).toBeInTheDocument();
    expect(screen.getByText('Arraste uma foto ou clique para escolher')).toBeInTheDocument();
  });

  it('o contador da descrição acompanha a digitação', async () => {
    const user = userEvent.setup();
    setup();
    renderRoute({ url: NEW });
    await user.type(await screen.findByLabelText('Descrição (opcional)'), 'Para a cozinha');
    expect(screen.getByText('14/500')).toBeInTheDocument();
  });

  it('cota: os valores sugeridos em ordem crescente, sem os campos vazios, e o item não vai', async () => {
    const user = userEvent.setup();
    const { writes } = setup();
    renderRoute({ url: NEW });
    await user.click(await screen.findByRole('radio', { name: 'Cota' }));
    expect(screen.getByLabelText('Título')).toHaveAttribute('placeholder', 'Lua de mel em Lisboa');
    expect(screen.queryByLabelText('Valor')).not.toBeInTheDocument();
    expect(
      screen.getByText('Quem presenteia escolhe um destes valores ou digita outro.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Título'), 'Lua de mel em Lisboa');
    await user.type(screen.getByLabelText('Valor sugerido 1'), '500');
    await user.click(screen.getByRole('button', { name: 'Adicionar valor' }));
    await user.type(screen.getByLabelText('Valor sugerido 2'), '100');
    await user.click(screen.getByRole('button', { name: 'Adicionar valor' }));
    await user.type(screen.getByLabelText('Valor sugerido 3'), '200,50');
    await user.click(screen.getByRole('button', { name: 'Adicionar valor' }));
    // Com 4 campos, o Adicionar valor some.
    expect(screen.getByLabelText('Valor sugerido 4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar valor' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toEqual({
      kind: 'fund',
      title: 'Lua de mel em Lisboa',
      description: null,
      imageId: null,
      amountCents: null,
      suggestedAmountsCents: [10000, 20050, 50000],
    });
  });

  it('cota: remover um valor, a trava no único campo e os erros de repetido e de faixa', async () => {
    const user = userEvent.setup();
    const { writes } = setup();
    renderRoute({ url: NEW });
    await user.click(await screen.findByRole('radio', { name: 'Cota' }));
    expect(screen.getByRole('button', { name: 'Remover o valor 1' })).toBeDisabled();

    await user.type(screen.getByLabelText('Título'), 'Cota');
    await user.type(screen.getByLabelText('Valor sugerido 1'), '100');
    await user.click(screen.getByRole('button', { name: 'Adicionar valor' }));
    await user.type(screen.getByLabelText('Valor sugerido 2'), '100,00');
    await user.click(screen.getByRole('button', { name: 'Adicionar valor' }));
    await user.type(screen.getByLabelText('Valor sugerido 3'), '0,5');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Este valor já está na lista.')).toBeInTheDocument();
    expect(screen.getByText('Usem um valor de R$ 1 a R$ 20.000.')).toBeInTheDocument();
    expect(writes).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Remover o valor 3' }));
    await user.click(screen.getByRole('button', { name: 'Remover o valor 2' }));
    expect(screen.queryByLabelText('Valor sugerido 2')).not.toBeInTheDocument();
    expect(screen.queryByText('Este valor já está na lista.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(writes).toHaveLength(1));
  });

  it('cota sem nenhum valor sugerido: o aviso do grupo de campos', async () => {
    const user = userEvent.setup();
    setup();
    renderRoute({ url: NEW });
    await user.click(await screen.findByRole('radio', { name: 'Cota' }));
    await user.type(screen.getByLabelText('Título'), 'Cota');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informem pelo menos um valor sugerido.')).toBeInTheDocument();
  });

  it('trocar o tipo guarda o que foi digitado em cada um', async () => {
    const user = userEvent.setup();
    setup();
    renderRoute({ url: NEW });
    await user.type(await screen.findByLabelText('Valor'), '300');
    await user.click(screen.getByRole('radio', { name: 'Cota' }));
    await user.type(screen.getByLabelText('Valor sugerido 1'), '100');
    await user.click(screen.getByRole('radio', { name: 'Item' }));
    expect(screen.getByLabelText('Valor')).toHaveValue('300');
    await user.click(screen.getByRole('radio', { name: 'Cota' }));
    expect(screen.getByLabelText('Valor sugerido 1')).toHaveValue('100');
  });

  it('Editar presente: abre com o que está salvo, e o PATCH leva o que mudou, com a imagem', async () => {
    const user = userEvent.setup();
    const { writes } = setup({ list: [panelas, lua] });
    const { router } = renderRoute({ url: '/app/presentes/g1/editar' });
    expect(
      await screen.findByRole('heading', { name: 'Editar presente', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toHaveValue('Jogo de panelas');
    expect(screen.getByLabelText('Descrição (opcional)')).toHaveValue('Para a cozinha nova.');
    expect(screen.getByLabelText('Valor')).toHaveValue('450,50');
    expect(screen.getByRole('img', { name: 'Imagem de Jogo de panelas' })).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Valor'));
    await user.type(screen.getByLabelText('Valor'), '500');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes'));
    expect(writes).toEqual([
      {
        method: 'PATCH',
        path: '/v1/weddings/w1/gifts/g1',
        body: {
          kind: 'item',
          title: 'Jogo de panelas',
          description: 'Para a cozinha nova.',
          imageId: 'i1',
          amountCents: 50000,
          suggestedAmountsCents: null,
        },
      },
    ]);
    expect(await screen.findByText('Alterações salvas.')).toBeInTheDocument();
  });

  it('o Salvar da edição manda um PATCH só, mesmo com dois cliques antes de o botão desabilitar', async () => {
    const { writes } = setup({
      list: [panelas],
      save: () => new Promise<Response>(() => undefined),
    });
    renderRoute({ url: '/app/presentes/g1/editar' });
    const save = await screen.findByRole('button', { name: 'Salvar' });
    act(() => {
      save.click();
      save.click();
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes).toHaveLength(1);
    expect(writes[0]?.method).toBe('PATCH');
  });

  it('Remover foto tira a imagem do pedido; trocar item por cota manda os campos do tipo novo', async () => {
    const user = userEvent.setup();
    const { writes } = setup({ list: [panelas] });
    renderRoute({ url: '/app/presentes/g1/editar' });
    await user.click(await screen.findByRole('button', { name: 'Remover foto' }));
    await user.click(screen.getByRole('radio', { name: 'Cota' }));
    await user.type(screen.getByLabelText('Valor sugerido 1'), '200');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toMatchObject({
      kind: 'fund',
      imageId: null,
      amountCents: null,
      suggestedAmountsCents: [20000],
    });
  });

  it('a cota abre com os valores sugeridos nos campos', async () => {
    setup({ list: [lua] });
    renderRoute({ url: '/app/presentes/g2/editar' });
    expect(await screen.findByRole('radio', { name: 'Cota' })).toBeChecked();
    expect(screen.getByLabelText('Valor sugerido 1')).toHaveValue('100');
    expect(screen.getByLabelText('Valor sugerido 2')).toHaveValue('500');
  });

  it('o presente que não está mais na lista: o aviso no lugar do formulário', async () => {
    setup({ list: [panelas] });
    renderRoute({ url: '/app/presentes/outro/editar' });
    expect(
      await screen.findByText('Este presente não está mais na lista. Atualizem a tela.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Editar presente' })).toBeInTheDocument();
  });

  it('o 400 do servidor volta ao campo pelo errors[].path', async () => {
    const user = userEvent.setup();
    setup({
      save: () =>
        apiError({
          status: 400,
          body: {
            errors: [
              { path: 'title', code: 'MAX_LENGTH' },
              { path: 'amountCents', code: 'MIN' },
            ],
          },
        }),
    });
    renderRoute({ url: NEW });
    await user.type(await screen.findByLabelText('Título'), 'Panelas');
    await user.type(screen.getByLabelText('Valor'), '10');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('O título passa de 80 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Usem um valor de R$ 1 a R$ 20.000.')).toBeInTheDocument();
  });

  it('a cota sem valor recusada pelo servidor (ARRAY_MIN_SIZE) pede o valor', async () => {
    const user = userEvent.setup();
    setup({
      save: () =>
        apiError({
          status: 400,
          body: { errors: [{ path: 'suggestedAmountsCents', code: 'ARRAY_MIN_SIZE' }] },
        }),
    });
    renderRoute({ url: NEW });
    await user.type(await screen.findByLabelText('Título'), 'Lua de mel');
    await user.click(screen.getByRole('radio', { name: 'Cota' }));
    await user.type(screen.getByLabelText('Valor sugerido 1'), '100');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informem pelo menos um valor sugerido.')).toBeInTheDocument();
  });

  it('o 409 do limite de 100 mostra o motivo e fica na página', async () => {
    const user = userEvent.setup();
    setup({ save: () => apiError({ status: 409, body: { error: 'GIFT_LIMIT_REACHED' } }) });
    const { router } = renderRoute({ url: NEW });
    await user.type(await screen.findByLabelText('Título'), 'Panelas');
    await user.type(screen.getByLabelText('Valor'), '10');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(
      await screen.findByText(
        'A lista chegou a 100 presentes, contando os encerrados. Removam um para adicionar outro.',
      ),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(NEW);
  });

  it.each([
    { who: 'casal', me: coupleMe(), url: '/app/presentes/g1/editar', text: 'Escolham outra.' },
    {
      who: 'cerimonialista',
      me: plannerMe(),
      url: '/cerimonialista/casamentos/w1/presentes/g1/editar',
      text: 'Escolha outra.',
    },
  ])(
    'a foto apagada antes do Salvar (IMAGE_NOT_FOUND), $who: o erro no campo Imagem e o resto mantido (418)',
    async ({ me, url, text }) => {
      const user = userEvent.setup();
      setup({
        me,
        list: [panelas],
        save: () => apiError({ status: 404, body: { error: 'IMAGE_NOT_FOUND' } }),
      });
      const { router, container } = renderRoute({ url });
      const title = await screen.findByLabelText('Título');
      await user.type(title, ' novas');
      await user.click(screen.getByRole('button', { name: 'Salvar' }));
      const message = `Esta foto não existe mais. ${text}`;
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByRole('group', { name: 'Imagem (opcional)' })).toHaveAccessibleDescription(
        message,
      );
      expect(title).toHaveValue('Jogo de panelas novas');
      expect(router.state.location.pathname).toBe(url);
      await expectNoA11yViolations({ container });
      // Tirar (ou trocar) a foto apaga o erro.
      await user.click(screen.getByRole('button', { name: 'Remover foto' }));
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    },
  );

  it('o 400 do servidor no imageId cai no aviso genérico (418)', async () => {
    const user = userEvent.setup();
    setup({
      list: [panelas],
      save: () =>
        apiError({ status: 400, body: { errors: [{ path: 'imageId', code: 'IS_UUID' }] } }),
    });
    renderRoute({ url: '/app/presentes/g1/editar' });
    await user.click(await screen.findByRole('button', { name: 'Salvar' }));
    expect(
      await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Esta foto não existe mais/)).not.toBeInTheDocument();
  });

  it('o 404 do presente na edição volta à lista com o aviso', async () => {
    const user = userEvent.setup();
    setup({
      list: [panelas],
      save: () => apiError({ status: 404, body: { error: 'GIFT_NOT_FOUND' } }),
    });
    const { router } = renderRoute({ url: '/app/presentes/g1/editar' });
    await user.click(await screen.findByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes'));
    expect(
      await screen.findByText('Este presente não está mais na lista. Atualizem a tela.'),
    ).toBeInTheDocument();
  });

  it('sem rede ao salvar: o texto da voz de quem usa a tela, com o que foi digitado mantido', async () => {
    const user = userEvent.setup();
    setup({
      me: plannerMe(),
      save: () => Promise.reject(new TypeError('Failed to fetch')) as never,
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes/novo' });
    await user.type(await screen.findByLabelText('Título'), 'Panelas');
    await user.type(screen.getByLabelText('Valor'), '10');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(
      await screen.findByText(
        'Não foi possível salvar agora. Verifique a conexão e tente de novo.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toHaveValue('Panelas');
  });

  it('casamento bloqueado: o Salvar desabilitado com o motivo', async () => {
    setup({ me: coupleMe({ blocked: true }) });
    renderRoute({ url: NEW });
    const save = await screen.findByRole('button', { name: 'Salvar' });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription('Indisponível enquanto o site está bloqueado.');
  });

  it('exclusão agendada: o Salvar desabilitado com o motivo (RN09)', async () => {
    setup({ me: coupleMe({ deletionScheduledFor: '2027-02-25' }) });
    renderRoute({ url: NEW });
    const save = await screen.findByRole('button', { name: 'Salvar' });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription('Indisponível enquanto a exclusão está agendada.');
  });

  it('Cancelar volta à lista sem gravar', async () => {
    const user = userEvent.setup();
    const { writes } = setup();
    const { router } = renderRoute({ url: NEW });
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes'));
    expect(writes).toEqual([]);
    expect(within(document.body).queryByText('Presente adicionado.')).not.toBeInTheDocument();
  });
});
