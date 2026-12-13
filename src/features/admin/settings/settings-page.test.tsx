import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminSettingsResponse } from '../../../shared/api/generated/model';
import { redirectTo } from '../../../shared/browser/redirect';
import { adminSettings } from './settings-fixtures';

vi.mock('../../../shared/browser/redirect', () => ({ redirectTo: vi.fn() }));

/*
 * As Configurações do Backoffice (Backoffice - cobrança RN10; Voz, Backoffice, páginas 21 e 22;
 * decisões 267, 274(2), 423(15) e 425).
 */

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-09-26T15:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(redirectTo).mockClear();
});

const me = (platformRole: 'admin' | 'support') => ({
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole },
  activeProfile: null,
  authenticatedAt: '2026-09-26T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';
const text = (value: string | null) => (value ?? '').replaceAll(' ', ' ');

function api({
  role = 'admin',
  settings = adminSettings,
  save,
  test,
}: {
  role?: 'admin' | 'support';
  settings?: () => AdminSettingsResponse;
  save?: () => Response | Promise<Response>;
  test?: () => Response | Promise<Response>;
} = {}) {
  const reads: string[] = [];
  const writes: { method: string; path: string; body: unknown }[] = [];
  mockApi(({ method, path, body }) => {
    const { pathname } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') return Response.json(me(role));
    if (pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (pathname === '/v1/admin/settings') {
      reads.push(path);
      return Response.json(settings());
    }
    if (method === 'PUT') {
      writes.push({ method, path: pathname, body });
      return save
        ? save()
        : Response.json({
            changed: true,
            referral: { ...settings().referral, ...(body as object) },
          });
    }
    if (method === 'POST') {
      writes.push({ method, path: pathname, body });
      return test
        ? test()
        : Response.json({ status: 'connected', testedAt: '2026-09-26T11:00:00.000Z', local: true });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, writes };
}

async function open() {
  const view = renderRoute({ url: '/admin/configuracoes' });
  await screen.findByRole('region', { name: 'Valores vigentes' });
  return view;
}

const field = (name: string) => screen.getByRole('textbox', { name });
const saveButton = () => screen.getByRole('button', { name: 'Salvar' });

async function retype(user: ReturnType<typeof userEvent.setup>, name: string, value: string) {
  await user.clear(field(name));
  await user.type(field(name), value);
  await user.tab();
}

describe('Configurações do Backoffice (RN10)', () => {
  it('os Valores vigentes, na ordem, com os números da API', async () => {
    api();
    await open();
    const panel = screen.getByRole('region', { name: 'Valores vigentes' });
    expect(panel).toHaveTextContent('Mudam só por uma nova versão do Kore.');
    const labels = [...panel.querySelectorAll('dt')].map((item) => item.textContent);
    const values = [...panel.querySelectorAll('dd')].map((item) => text(item.textContent));
    expect(labels.map((label, index) => `${label}: ${values[index]}`)).toEqual([
      'Ativação: R$ 149',
      'Por mês: R$ 29',
      'Preço máximo da publicação: R$ 449',
      'Desconto do Pix: 3%',
      'Parcelamento: Até 6x sem juros',
      'De 7x a 12x: 3,99% + R$ 0,49 sobre o valor',
      'Parcela mínima: R$ 5',
      'Data de saída do ar: Até 12 meses depois do casamento',
      'Retenção: 6 meses depois de expirar',
      'Pedido de repasse: No máximo a cada 30 dias, contados do último',
      'Versão de preço: 2026-11',
    ]);
    expect(await screen.findByText('Vale para cerimonialistas.')).toBeInTheDocument();
    expect(screen.getByText('Última mudança em 26/09/2026 por Renata Lima')).toBeInTheDocument();
    expect(document.title).toBe('Configurações · Backoffice do Kore');
    await expectNoA11yViolations({ container: document.body });
  });

  it.each([
    [{ userId: 'u1', name: null }, 'Última mudança em 26/09/2026'],
    [null, null],
  ])('quem mudou por último (%o)', async (updatedBy, line) => {
    api({
      settings: () => adminSettings({ referral: { ...adminSettings().referral, updatedBy } }),
    });
    await open();
    expect(screen.queryByText(/Última mudança/)?.textContent ?? null).toBe(line);
  });

  it('o suporte vê só o aviso, sem ler as Configurações', async () => {
    const { reads } = api({ role: 'support' });
    renderRoute({ url: '/admin/configuracoes' });
    expect(await screen.findByText('Só o admin acessa as configurações.')).toBeInTheDocument();
    expect(reads).toHaveLength(0);
  });

  it('em foco só o número; sem mudança o Salvar fica desabilitado', async () => {
    api();
    const user = userEvent.setup();
    await open();
    expect(field('Comissão padrão')).toHaveValue('20%');
    expect(field('Prazo de liberação')).toHaveValue('30 dias');
    expect(saveButton()).toBeDisabled();
    await user.click(field('Comissão padrão'));
    expect(field('Comissão padrão')).toHaveValue('20');
    await user.tab();
    expect(field('Comissão padrão')).toHaveValue('20%');
    expect(saveButton()).toBeDisabled();
    await retype(user, 'Comissão padrão', '22');
    expect(field('Comissão padrão')).toHaveValue('22%');
    expect(saveButton()).toBeEnabled();
    await retype(user, 'Comissão padrão', '20%');
    expect(saveButton()).toBeDisabled();
  });

  it('ao entrar no campo, o que se digita troca o número', async () => {
    api();
    const user = userEvent.setup();
    await open();
    act(() => field('Prazo de liberação').focus());
    await user.keyboard('45');
    expect(field('Prazo de liberação')).toHaveValue('45');
    await user.tab();
    expect(field('Prazo de liberação')).toHaveValue('45 dias');
  });

  it('fora do formato, o erro no campo e nada é salvo', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    await retype(user, 'Desconto de indicação', '12');
    await retype(user, 'Comissão padrão', '120');
    expect(field('Comissão padrão')).toHaveValue('120');
    expect(field('Comissão padrão')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Comissão padrão')).toHaveAccessibleDescription(
      'Informe um percentual de 0 a 100.',
    );
    await retype(user, 'Prazo de liberação', '91');
    expect(field('Prazo de liberação')).toHaveAccessibleDescription(
      'Informe um prazo de 0 a 90 dias.',
    );
    await retype(user, 'Repasse mínimo', '0');
    expect(text(field('Repasse mínimo').getAttribute('value'))).toBe('0');
    expect(screen.getByText(/Informe um valor a partir de/)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    await user.type(field('Repasse mínimo'), '{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('confirma com o antes e o depois, salva e relê', async () => {
    let saved = adminSettings();
    const { writes } = api({ settings: () => saved });
    const user = userEvent.setup();
    await open();
    await retype(user, 'Comissão padrão', '22');
    await retype(user, 'Prazo de liberação', '1');
    saved = adminSettings({
      referral: { ...saved.referral, defaultRatePercent: 22, commissionHoldDays: 1 },
    });
    await user.click(saveButton());
    const dialog = screen.getByRole('dialog', { name: 'Salvar as mudanças da indicação?' });
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Comissão padrão: 20% → 22%', 'Prazo de liberação: 30 dias → 1 dia']);
    expect(dialog).toHaveTextContent('Vale para os pagamentos novos. Os já feitos não mudam.');
    expect(dialog).not.toHaveTextContent('O repasse mínimo novo');
    await expectNoA11yViolations({ container: dialog });
    await user.click(within(dialog).getByRole('button', { name: 'Salvar mudanças' }));
    expect(await screen.findByText('Configurações salvas.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes).toEqual([
      {
        method: 'PUT',
        path: '/v1/admin/settings/referral',
        body: {
          defaultRatePercent: 22,
          referralDiscountPercent: 10,
          commissionHoldDays: 1,
          payoutMinCents: 5000,
        },
      },
    ]);
    expect(field('Comissão padrão')).toHaveValue('22%');
    expect(saveButton()).toBeDisabled();
  });

  it.each([
    [['Repasse mínimo'], false, true],
    [['Repasse mínimo', 'Desconto de indicação'], true, true],
  ])('a frase da confirmação depende do campo (%o)', async (names, payments, payoutMin) => {
    api();
    const user = userEvent.setup();
    await open();
    for (const name of names) await retype(user, name, '40');
    await user.click(saveButton());
    const content = text(screen.getByRole('dialog').textContent);
    expect(content.includes('Vale para os pagamentos novos. Os já feitos não mudam.')).toBe(
      payments,
    );
    expect(
      content.includes(
        'O repasse mínimo novo vale para os próximos pedidos e para liberar os retidos.',
      ),
    ).toBe(payoutMin);
    expect(content).toContain('Repasse mínimo: R$ 50 → R$ 40');
  });

  it('dois cliques seguidos no Salvar mudanças mandam um PUT só, e o próximo salvar vale', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    const change = async (value: string) => {
      await retype(user, 'Comissão padrão', value);
      await user.click(saveButton());
      return screen.getByRole('button', { name: 'Salvar mudanças' });
    };
    const confirm = await change('25');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes).toHaveLength(1);
    await user.click(await change('30'));
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  it('o 422 fecha a confirmação e marca o campo recusado', async () => {
    api({
      save: () =>
        apiError({
          status: 422,
          body: {
            error: 'REFERRAL_SETTINGS_OUT_OF_RANGE',
            errors: [{ path: 'payoutMinCents', code: 'too_big', params: {} }],
          },
        }),
    });
    const user = userEvent.setup();
    await open();
    await retype(user, 'Repasse mínimo', '60');
    await user.click(saveButton());
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(field('Repasse mínimo')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/Informe um valor a partir de/)).toBeInTheDocument();
  });

  it('na outra falha, o aviso genérico com a confirmação aberta', async () => {
    api({ save: () => apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } }) });
    const user = userEvent.setup();
    await open();
    await retype(user, 'Comissão padrão', '22');
    await user.click(saveButton());
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }));
    expect(await screen.findByText(generic)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('sem sessão recente, leva ao Entrar do Backoffice com o aviso e a volta', async () => {
    const { writes } = api({
      save: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const user = userEvent.setup();
    const { router } = await open();
    await retype(user, 'Comissão padrão', '22');
    await user.click(saveButton());
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }));
    expect(
      await screen.findByText('Por segurança, entre de novo para continuar.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/entrar');
    await user.click(screen.getByRole('button', { name: 'Entrar com o Google' }));
    expect(vi.mocked(redirectTo).mock.calls[0]?.[0].url).toContain('next=%2Fadmin%2Fconfiguracoes');
    expect(writes).toHaveLength(1);
  });

  it('as Integrações: o selo, a linha do teste e os mapas desabilitados com o motivo', async () => {
    api();
    await open();
    const [asaas, email, maps] = within(
      screen.getByRole('region', { name: 'Integrações' }),
    ).getAllByRole('listitem') as [HTMLElement, HTMLElement, HTMLElement];
    expect(asaas).toHaveTextContent('Asaas');
    expect(asaas).toHaveTextContent('Conectado');
    expect(asaas).toHaveTextContent('Teste em 26/09 às 08h00');
    expect(email).toHaveTextContent('Não testado');
    expect(email).not.toHaveTextContent('Teste em');
    expect(maps).toHaveTextContent('Não configurado');
    const disabled = within(maps).getByRole('button', { name: 'Testar conexão' });
    expect(disabled).toBeDisabled();
    expect(disabled).toHaveAccessibleDescription(
      'Serviço de mapas Disponível quando o serviço de mapas for configurado.',
    );
    expect(screen.getByText('As credenciais ficam no servidor, fora desta tela.')).toBeVisible();
  });

  it.each([
    ['2026-09-26T11:00:00.000Z', 'Sem resposta às 08h00.'],
    ['2026-09-25T11:00:00.000Z', 'Sem resposta em 25/09 às 08h00.'],
  ])('a falha do teste de %s', async (testedAt, start) => {
    api({
      settings: () =>
        adminSettings({
          integrations: [{ name: 'asaas', status: 'failed', testedAt, local: false }],
        }),
    });
    await open();
    expect(screen.getByText('Falhou')).toBeInTheDocument();
    expect(
      screen.getByText(
        `${start} Tente de novo. Se continuar, confira no servidor a credencial desta integração.`,
      ),
    ).toBeInTheDocument();
  });

  it('o teste mostra "Testando…" e depois o resultado, sem Toast', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { writes } = api({
      test: () =>
        held.then(() =>
          Response.json({ status: 'connected', testedAt: '2026-09-26T11:00:00.000Z', local: true }),
        ),
    });
    const user = userEvent.setup();
    await open();
    const item = () =>
      screen.getByRole('heading', { name: 'Amazon SES' }).closest('li') as HTMLElement;
    await user.click(within(item()).getByRole('button', { name: 'Testar conexão' }));
    expect(within(item()).getByRole('button', { name: 'Testando…' })).toBeDisabled();
    release();
    expect(await within(item()).findByText('Conectado (local)')).toBeInTheDocument();
    expect(item()).toHaveTextContent('Teste em 26/09 às 08h00');
    expect(writes.map((write) => write.path)).toEqual(['/v1/admin/integrations/email/test']);
  });

  it('dois toques seguidos no Testar mandam um teste só (430)', async () => {
    const { writes } = api({ test: () => new Promise<Response>(() => {}) });
    await open();
    const first = screen.getAllByRole('button', { name: 'Testar conexão' })[0] as HTMLElement;
    act(() => {
      fireEvent.click(first);
      fireEvent.click(first);
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(writes).toHaveLength(1);
  });

  it.each([429, 409])('o pedido do teste que falha (%i) avisa e relê', async (status) => {
    const { reads } = api({
      test: () => apiError({ status, body: { error: 'INTEGRATION_NOT_CONFIGURED' } }),
    });
    const user = userEvent.setup();
    await open();
    const before = reads.length;
    const first = screen.getAllByRole('button', { name: 'Testar conexão' })[0] as HTMLElement;
    await user.click(first);
    expect(await screen.findByText(generic)).toBeInTheDocument();
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });
});
