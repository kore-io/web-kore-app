import { render } from '@testing-library/react';
import { createMemoryRouter, matchRoutes, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { areaPaths, plannerWeddingBase } from './area';
import { paths } from './paths';
import { routes } from './routes';

function routeIdAt({ url }: { url: string }) {
  const matches = matchRoutes(routes, url);
  return matches?.at(-1)?.route.id;
}

describe('rotas do app (decisões 139, 146, 147 e 198)', () => {
  it('os caminhos aprovados', () => {
    expect(paths).toEqual({
      signIn: '/entrar',
      signInConfirm: '/entrar/confirmar',
      signInGoogle: '/entrar/google',
      invite: '/convite/:token',
      eventStaffInvite: '/convite-equipe/:token',
      eventStaffHome: '/equipe',
      eventStaffWedding: '/equipe/:weddingId',
      profiles: '/perfis',
      signUp: '/cadastro',
      sessionExpired: '/sessao-expirada',
      coupleArea: '/app',
      plannerWedding: '/cerimonialista/casamentos/:weddingId',
      plannerArea: '/cerimonialista',
      plannerNewWedding: '/cerimonialista/casamentos/novo',
      plannerReferral: '/cerimonialista/link-de-indicacao',
      plannerTemplates: '/cerimonialista/modelos',
      plannerCommissions: '/cerimonialista/comissoes',
      plannerPayoutData: '/cerimonialista/dados-para-receber',
      plannerPayoutDataHistory: '/cerimonialista/dados-para-receber/historico',
      plannerPayoutDataConfirm: '/cerimonialista/dados-para-receber/confirmar',
      payoutData: '/dados-para-receber',
      payoutDataConfirm: '/dados-para-receber/confirmar',
      pixKeyConfirm: '/chave-pix/confirmar',
      pixKeyCancel: '/cancelar-troca-pix',
      account: '/conta',
      accountDeletion: '/conta/excluir',
      emailChangeCancel: '/cancelar-troca-email',
      myData: '/meus-dados',
      plannerNotifications: '/cerimonialista/notificacoes',
      plannerProfile: '/cerimonialista/perfil',
      plannerSettings: '/cerimonialista/configuracoes',
      plannerSettingsAccess: '/cerimonialista/configuracoes/acesso',
      plannerSettingsNotifications: '/cerimonialista/configuracoes/notificacoes',
      plannerSignUp: '/cerimonialista/cadastro',
      adminArea: '/admin',
      adminSignIn: '/admin/entrar',
      adminNoAccess: '/admin/sem-acesso',
      adminWeddings: '/admin/casamentos',
      adminWedding: '/admin/casamentos/:id',
      adminViewAs: '/admin/ver-como/:weddingId',
      adminBilling: '/admin/cobranca',
      adminPayment: '/admin/cobranca/:id',
      adminPlanners: '/admin/cerimonialistas',
      adminPlanner: '/admin/cerimonialistas/:id',
      adminPayouts: '/admin/cerimonialistas/repasses',
      adminDataRequests: '/admin/pedidos-do-titular',
      adminLog: '/admin/log',
      adminAlerts: '/admin/alertas',
      adminSettings: '/admin/configuracoes',
    });
  });

  it('os caminhos das telas do casamento, a partir do caminho-base (Colaboradora RN09)', () => {
    const { guestParty, guestPartyEdit, siteSection, giftsEdit, ...couple } = areaPaths('/app');
    expect(couple).toEqual({
      dashboard: '/app',
      guests: '/app/convidados',
      guestImport: '/app/convidados/importar',
      guestExport: '/app/convidados/exportar',
      guestTags: '/app/convidados/tags',
      guestTrash: '/app/convidados/lixeira',
      guestNew: '/app/convidados/novo',
      deliveries: '/app/envios',
      deliveryInvites: '/app/envios/convites',
      deliverySaveTheDate: '/app/envios/save-the-date',
      deliveryReminder: '/app/envios/lembrete',
      deliveryDeadline: '/app/envios/prazo',
      songs: '/app/musicas',
      collaborators: '/app/colaboradores',
      notifications: '/app/notificacoes',
      settingsNotifications: '/app/configuracoes/notificacoes',
      settingsWedding: '/app/configuracoes/casamento',
      settingsAccess: '/app/configuracoes/acesso',
      billing: '/app/cobranca',
      billingPublish: '/app/cobranca/publicar',
      billingEndDate: '/app/cobranca/data-de-saida',
      billingPix: '/app/cobranca/pix',
      site: '/app/site',
      gifts: '/app/presentes',
      giftsNew: '/app/presentes/novo',
      giftsDeclared: '/app/presentes/informados',
      giftsPixKey: '/app/presentes/chave-pix',
      giftsPixKeyHistory: '/app/presentes/chave-pix/historico',
      eventDay: '/app/dia-do-evento',
      eventDaySeating: '/app/dia-do-evento/mapa',
      eventDayCheckIn: '/app/dia-do-evento/check-in',
    });
    expect(guestParty({ partyId: 'p1' })).toBe('/app/convidados/grupos/p1');
    expect(guestPartyEdit({ partyId: 'p1' })).toBe('/app/convidados/grupos/p1/editar');
    expect(giftsEdit({ giftId: 'g1' })).toBe('/app/presentes/g1/editar');
    expect(siteSection({ section: 'faq' })).toBe('/app/site/faq');
    const planner = areaPaths(plannerWeddingBase({ weddingId: 'w9' }));
    expect(planner.guests).toBe('/cerimonialista/casamentos/w9/convidados');
    expect(planner.guestParty({ partyId: 'p1' })).toBe(
      '/cerimonialista/casamentos/w9/convidados/grupos/p1',
    );
  });

  it.each([
    ['/cerimonialista/casamentos/w9', 'planner-dashboard'],
    ['/cerimonialista/casamentos/w9/convidados', 'planner-guests'],
    ['/cerimonialista/casamentos/w9/convidados/grupos/p1', 'planner-guest-party'],
    ['/cerimonialista/casamentos/w9/envios/convites', 'planner-delivery-invites'],
    ['/cerimonialista/casamentos/w9/site/dados-basicos', 'planner-site-editor'],
    ['/cerimonialista/casamentos/w9/presentes', 'planner-gifts'],
    ['/cerimonialista/casamentos/w9/presentes/informados', 'planner-gifts-declared'],
    ['/cerimonialista/casamentos/w9/presentes/chave-pix', 'planner-gifts-pix-key'],
    [
      '/cerimonialista/casamentos/w9/presentes/chave-pix/historico',
      'planner-gifts-pix-key-history',
    ],
    ['/cerimonialista/casamentos/w9/dia-do-evento/mapa', 'planner-event-day-seating'],
    ['/cerimonialista/casamentos/w9/dia-do-evento/check-in', 'planner-event-day-check-in'],
    ['/cerimonialista/casamentos/w9/musicas', 'planner-songs'],
    ['/cerimonialista/casamentos/w9/colaboradores', 'planner-collaborators'],
    ['/cerimonialista/casamentos/w9/cobranca', 'planner-billing'],
    ['/cerimonialista/casamentos/w9/cobranca/publicar', 'planner-billing-publish'],
  ])('%s abre a mesma tela na área da colaboradora (%s)', (url, id) => {
    expect(routeIdAt({ url })).toBe(id);
  });

  it.each([
    ['/cerimonialista', 'planner-area-my-weddings'],
    ['/cerimonialista/cadastro', 'planner-sign-up'],
    // O caminho estático do Novo casamento vale sobre o casamento da rota.
    ['/cerimonialista/casamentos/novo', 'planner-area-new-wedding'],
    ['/cerimonialista/link-de-indicacao', 'planner-area-referral'],
    ['/cerimonialista/modelos', 'planner-area-templates'],
    ['/cerimonialista/notificacoes', 'planner-area-notifications'],
    ['/cerimonialista/perfil', 'planner-area-profile'],
    ['/cerimonialista/configuracoes/acesso', 'planner-area-settings-access'],
    ['/cerimonialista/configuracoes/notificacoes', 'planner-area-settings-notifications'],
  ])('%s abre a tela da Área do cerimonialista (%s)', (url, id) => {
    expect(routeIdAt({ url })).toBe(id);
  });

  it.each([
    ['/entrar?error=google_unverified', 'sign-in'],
    ['/entrar/confirmar?token=abc', 'sign-in-confirm'],
    ['/entrar/google?step=choose_profile&next=%2Fapp', 'sign-in-google'],
    ['/convite/tok_123', 'invite'],
    ['/convite-equipe/tok_123', 'event-staff-invite'],
    ['/equipe', 'event-staff-home'],
    ['/equipe/w1', 'event-staff-check-in'],
    ['/perfis', 'profiles'],
    ['/cadastro', 'sign-up'],
    ['/sessao-expirada', 'session-expired'],
    ['/app/convidados?resposta=pendentes', 'guests'],
    ['/app/convidados/importar', 'guest-import'],
    ['/app/convidados/exportar', 'guest-export'],
    ['/app/convidados/novo', 'guest-new'],
    ['/app/convidados/grupos/p1/editar', 'guest-party-edit'],
    ['/app/site', 'site'],
    ['/app/presentes', 'gifts'],
    ['/app/presentes/novo', 'gifts-new'],
    ['/app/presentes/g1/editar', 'gifts-edit'],
    ['/app/presentes/informados', 'gifts-declared'],
    ['/app/presentes/chave-pix', 'gifts-pix-key'],
    ['/app/presentes/chave-pix/historico', 'gifts-pix-key-history'],
    ['/app/musicas', 'songs'],
    ['/app/notificacoes', 'notifications'],
    ['/app/configuracoes/notificacoes', 'settings-notifications'],
    ['/app/configuracoes/acesso', 'settings-access'],
    ['/chave-pix/confirmar', 'pix-key-confirm'],
    ['/cancelar-troca-pix', 'pix-key-cancel'],
    ['/app/site/dados-basicos', 'site-editor'],
    ['/app/convidados/tags', 'guest-tags'],
    ['/app/convidados/lixeira', 'guest-trash'],
    ['/app/convidados/grupos/0190f3a2-0000-7000-8000-000000000001', 'guest-party'],
    ['/app', 'dashboard'],
  ])('%s abre a rota %s', (url, id) => {
    expect(routeIdAt({ url })).toBe(id);
  });

  it.each(['/', '/caminho-que-nao-existe'])('%s volta para a área do casal', (url) => {
    const router = createMemoryRouter(routes, { initialEntries: [url] });
    render(<RouterProvider router={router} />);
    expect(router.state.location.pathname).toBe('/app');
  });
});
