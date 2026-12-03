import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { SiteSectionResponse } from '../../../shared/api/generated/model';
import {
  activePixKey,
  coupleMe,
  noPixKey,
  pendingPixKey,
  plannerMe,
} from '../../gifts/list/gifts-test-fixtures';
import { baseSections, siteWith } from './section-test-fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

const em = (text: string) => text.replaceAll('-mail', '-⁠mail');

const gifts = (over: Partial<SiteSectionResponse> = {}): SiteSectionResponse =>
  ({
    type: 'gifts',
    title: 'Presentes',
    content: {},
    enabled: true,
    empty: false,
    ...over,
  }) as SiteSectionResponse;

function setup({
  section = gifts(),
  pixKey = activePixKey,
  me = coupleMe(),
}: {
  section?: SiteSectionResponse;
  pixKey?: Record<string, unknown>;
  me?: Record<string, unknown>;
} = {}) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  mockApi((req) => {
    const { method, path } = req;
    if (path === '/v1/me') return Response.json(me);
    if (path === '/v1/weddings/w1/site') {
      return Response.json(siteWith({ sections: [...baseSections, section] }));
    }
    if (path === '/v1/weddings/w1/pix-key') {
      calls.push(req);
      return Response.json(pixKey);
    }
    if (path === '/v1/weddings/w1/site/sections/gifts' && method === 'PUT') {
      calls.push(req);
      return Response.json({ ...(req.body as object), type: 'gifts', empty: false });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

describe('Site › Editor › Presentes (G2 RN08; decisões 375, 379, 380 e 396)', () => {
  it('a seção entra na lista depois da FAQ, com o título, o Switch, o apoio e o link para a lista', async () => {
    setup();
    const { container } = renderRoute({ url: '/app/site/presentes' });
    expect(await screen.findByRole('heading', { name: 'Presentes', level: 2 })).toBeInTheDocument();
    const list = screen.getByRole('navigation', { name: 'Seções' });
    const names = within(list)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(names.indexOf('FAQdesligada') + 1).toBe(names.indexOf('Presentesligada'));
    expect(within(list).getByRole('link', { name: /Presentes/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('switch', { name: 'Mostrar a seção no site' })).toBeChecked();
    expect(screen.getByLabelText('Título da seção')).toHaveValue('Presentes');
    expect(screen.getByText(/Os presentes ficam em Presentes\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver a lista de presentes' })).toHaveAttribute(
      'href',
      '/app/presentes',
    );
    await expectNoA11yViolations({ container });
  });

  it('desligada: sem leitura da chave nem aviso, e o estado "desligada" na lista', async () => {
    const calls = setup({ section: gifts({ enabled: false }), pixKey: noPixKey });
    renderRoute({ url: '/app/site/presentes' });
    await screen.findByRole('heading', { name: 'Presentes', level: 2 });
    expect(screen.getByRole('switch', { name: 'Mostrar a seção no site' })).not.toBeChecked();
    expect(
      within(screen.getByRole('navigation', { name: 'Seções' })).getByRole('link', {
        name: /Presentes/,
      }),
    ).toHaveTextContent('Presentesdesligada');
    expect(calls).toEqual([]);
    expect(screen.queryByText(/Sem a chave Pix/)).not.toBeInTheDocument();
  });

  it('ligada e vazia, com chave: o estado "vazia" da lista', async () => {
    setup({ section: gifts({ empty: true }) });
    renderRoute({ url: '/app/site/presentes' });
    await screen.findByRole('heading', { name: 'Presentes', level: 2 });
    await waitFor(() =>
      expect(
        within(screen.getByRole('navigation', { name: 'Seções' })).getByRole('link', {
          name: /Presentes/,
        }),
      ).toHaveTextContent('Presentesvazia'),
    );
  });

  it('ligada sem chave Pix: o estado "ligada sem chave", o Alert e o Cadastrar chave Pix que leva à chave', async () => {
    const user = userEvent.setup();
    setup({ pixKey: noPixKey });
    const { router } = renderRoute({ url: '/app/site/presentes' });
    expect(
      await screen.findByText(
        'Sem a chave Pix, o site não mostra os presentes. Cadastrem a chave Pix.',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'Seções' })).getByRole('link', {
        name: /Presentes/,
      }),
    ).toHaveTextContent('Presentesligada sem chave');
    await user.click(screen.getByRole('button', { name: 'Cadastrar chave Pix' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes/chave-pix'));
  });

  it('com a primeira chave esperando o link: o aviso próprio e o Ver a chave Pix', async () => {
    setup({ pixKey: pendingPixKey });
    renderRoute({ url: '/app/site/presentes' });
    expect(
      await screen.findByText(
        em(
          'A chave Pix ainda espera a confirmação pelo e-mail. Até lá, o site não mostra os presentes.',
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver a chave Pix' })).toBeInTheDocument();
  });

  it('a cerimonialista: o aviso no singular e sem o botão de cadastrar', async () => {
    setup({ pixKey: noPixKey, me: plannerMe() });
    renderRoute({ url: '/cerimonialista/casamentos/w1/site/presentes' });
    expect(
      await screen.findByText(
        'Sem a chave Pix, o site não mostra os presentes. Só o casal pode cadastrar a chave Pix.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cadastrar chave Pix' })).not.toBeInTheDocument();
  });

  it('desligar e salvar manda só o Switch e o título, com o conteúdo vazio; o título é obrigatório', async () => {
    const user = userEvent.setup();
    const calls = setup();
    renderRoute({ url: '/app/site/presentes' });
    await user.click(await screen.findByRole('switch', { name: 'Mostrar a seção no site' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(calls.filter((call) => call.method === 'PUT')).toEqual([
        {
          method: 'PUT',
          path: '/v1/weddings/w1/site/sections/gifts',
          body: { enabled: false, title: 'Presentes', content: {} },
        },
      ]),
    );
    expect(await screen.findByText('Alterações salvas.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Título da seção'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Deem um título à seção.')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
  });
});
