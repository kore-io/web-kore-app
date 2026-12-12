import type { ReactElement } from 'react';
import { Navigate, type RouteObject } from 'react-router';
import { EventStaffInvitePage } from '../features/access/pages/event-staff-invite-page';
import { InvitePage } from '../features/access/pages/invite-page';
import { ProfilesPage } from '../features/access/pages/profiles-page';
import { SessionExpiredPage } from '../features/access/pages/session-expired-page';
import { SignInConfirmPage } from '../features/access/pages/sign-in-confirm-page';
import { SignInGooglePage } from '../features/access/pages/sign-in-google-page';
import { SignInPage } from '../features/access/pages/sign-in-page';
import { SignUpPage } from '../features/access/pages/sign-up-page';
import { PlannerAreaLayout } from '../features/planner/layout/planner-area-layout';
import { NewWeddingPage } from '../features/planner/new-wedding/new-wedding-page';
import { MyWeddingsPage } from '../features/planner/my-weddings/my-weddings-page';
import { PlannerAccessSettingsPage } from '../features/planner/pages/planner-access-settings-page';
import { PlannerProfilePage } from '../features/planner/pages/planner-profile-page';
import { PlannerSettingsLayout } from '../features/planner/pages/planner-settings-layout';
import { PlannerSignUpPage } from '../features/planner/pages/planner-sign-up-page';
import { ReferralLinkPage } from '../features/planner/referral/referral-link-page';
import { TemplatesPage } from '../features/planner/templates/templates-page';
import { CollaboratorsPage } from '../features/collaborators/pages/collaborators-page';
import { CoupleAccessSettingsPage } from '../features/access/pages/couple-access-settings-page';
import { DeclaredGiftsPage } from '../features/gifts/declared/declared-gifts-page';
import { CancelPixKeyLinkPage } from '../features/gifts/pix-key/cancel-pix-key-link-page';
import { AccountPage } from '../features/account/account-page';
import { AccountDeletionPage } from '../features/account/deletion/deletion-page';
import { CancelEmailChangePage } from '../features/access/pages/cancel-email-change-page';
import { DataDownloadPage } from '../features/account/export/data-download-page';
import { CouplePixKeyConfirmPage } from '../features/gifts/pix-key/couple-pix-key-confirm-page';
import { CouplePixKeyHistoryPage } from '../features/gifts/pix-key/couple-pix-key-history-page';
import { CouplePixKeyPage } from '../features/gifts/pix-key/couple-pix-key-page';
import { EditGiftPage, NewGiftPage } from '../features/gifts/list/gift-form-page';
import { GiftsListPage } from '../features/gifts/list/gifts-list-page';
import { PresentesLayout } from '../features/gifts/presentes-layout';
import { EventDayLayout } from '../features/event-day/event-day-layout';
import { LazyCheckInRoute } from '../features/event-day/check-in/lazy-check-in-route';
import { SeatingPage } from '../features/event-day/seating/seating-page';
import { EventStaffArea } from '../features/event-day/staff/event-staff-area';
import { EventStaffHomePage } from '../features/event-day/staff/event-staff-home-page';
import { EndDatePage } from '../features/billing/end-date/end-date-page';
import { PaymentsPage } from '../features/billing/payments/payments-page';
import { PixPage } from '../features/billing/pix/pix-page';
import { PublishPage } from '../features/billing/publish/publish-page';
import { DashboardPage } from '../features/dashboard/pages/dashboard-page';
import { DeadlinePage } from '../features/deliveries/pages/deadline-page';
import { DeliveriesLayout } from '../features/deliveries/pages/deliveries-layout';
import { SendPage } from '../features/deliveries/pages/send-page';
import { GuestsLayout } from '../features/guests/pages/guests-layout';
import { GuestsPage } from '../features/guests/pages/guests-page';
import { ExportPage } from '../features/guests/pages/export-page';
import { SiteEditorPage } from '../features/site/pages/site-editor-page';
import { SongsPage } from '../features/songs/pages/songs-page';
import { NotificationSettingsPage } from '../features/notifications/pages/notification-settings-page';
import { NotificationsPage } from '../features/notifications/pages/notifications-page';
import { PlannerNotificationSettingsPage } from '../features/planner/notifications/planner-notification-settings-page';
import { PlannerNotificationsPage } from '../features/planner/notifications/planner-notifications-page';
import { PLANNER_TEMPLATE_ACTIONS } from '../features/planner/templates/apply-template';
import { SectionTemplateActionsProvider } from '../features/site/sections/template-actions';
import { ImportPage } from '../features/guests/pages/import-page';
import { EditPartyPage, NewPartyPage } from '../features/guests/pages/party-form-page';
import { PartyPanelPage } from '../features/guests/pages/party-panel-page';
import { TagsPage } from '../features/guests/pages/tags-page';
import { TrashPage } from '../features/guests/pages/trash-page';
import { AppRoot } from './app-root';
import { CoupleAreaLayout } from './layout/couple-area-layout';
import { FIRST_SECTION_SLUG } from '../features/site/sections';
import { PlannerWeddingArea } from './layout/planner-wedding-area';
import { SupportDashboardRedirect } from './layout/support-dashboard-redirect';
import { SupportWeddingArea } from './layout/support-wedding-area';
import { paths } from './paths';
import { WeddingSettingsPage } from '../features/billing/deletion/wedding-settings-page';
import { CommissionsPage } from '../features/planner/commissions/commissions-page';
import { PaymentDialog } from '../features/admin/billing/payment-dialog';
import { AdminPaymentsPage } from '../features/admin/billing/payments-page';
import { AdminDataRequestsPage } from '../features/admin/data-requests/data-requests-page';
import { AdminPayoutsPage } from '../features/admin/payouts/payouts-page';
import { AdminAlertsPage } from '../features/admin/alerts/alerts-page';
import { AdminGuard } from '../features/admin/access/admin-guard';
import { AdminNoAccessPage } from '../features/admin/access/admin-no-access-page';
import { AdminSettingsPage } from '../features/admin/settings/settings-page';
import { AdminSignInPage } from '../features/admin/access/admin-sign-in-page';
import { AdminOnly } from '../features/admin/layout/admin-only';
import { AdminLogPage } from '../features/admin/log/log-page';
import { AdminOverviewPage } from '../features/admin/overview/overview-page';
import { AdminReferrerPage } from '../features/admin/referrer/referrer-page';
import { AdminReferrersPage } from '../features/admin/referrers/referrers-page';
import { AdminWeddingPage } from '../features/admin/wedding/wedding-page';
import { AdminWeddingsPage } from '../features/admin/weddings/weddings-page';
import { PayoutDataPage } from '../features/planner/payout-data/payout-data-page';
import {
  NeutralPixKeyConfirmRedirect,
  PixKeyConfirmPage,
} from '../features/planner/payout-data/pix-key-confirm-page';
import { PixKeyHistoryPage } from '../features/planner/payout-data/pix-key-history-page';

/**
 * As telas do casamento, com caminhos relativos ao caminho-base da área (Colaboradora
 * RN09): montadas em `/app` (o casal), em `/cerimonialista/casamentos/:weddingId` (a
 * colaboradora) e em `/admin/ver-como/:weddingId` (o Ver como o casal do staff; Backoffice -
 * acesso RN08). O `prefix` deixa os ids das rotas únicos.
 */
function areaRoutes({ prefix }: { prefix: 'couple' | 'planner' | 'support' }): RouteObject[] {
  // As notificações são pessoais de quem tem a conta; no Ver como o casal não há nenhuma
  // (RN08; decisão 403(5)): o endereço vai ao Dashboard.
  const personal = ({ couple, planner }: { couple: ReactElement; planner: string }) =>
    prefix === 'couple' ? (
      couple
    ) : prefix === 'planner' ? (
      <Navigate to={planner} replace />
    ) : (
      <SupportDashboardRedirect />
    );
  const routes: RouteObject[] = [
    { id: 'dashboard', index: true, element: <DashboardPage /> },
    {
      path: 'convidados',
      element: <GuestsLayout />,
      children: [
        { id: 'guests', index: true, element: <GuestsPage /> },
        { id: 'guest-import', path: 'importar', element: <ImportPage /> },
        { id: 'guest-export', path: 'exportar', element: <ExportPage /> },
        { id: 'guest-tags', path: 'tags', element: <TagsPage /> },
        { id: 'guest-trash', path: 'lixeira', element: <TrashPage /> },
      ],
    },
    { id: 'guest-party', path: 'convidados/grupos/:partyId', element: <PartyPanelPage /> },
    { id: 'guest-new', path: 'convidados/novo', element: <NewPartyPage /> },
    {
      id: 'site',
      path: 'site',
      element: <Navigate to={FIRST_SECTION_SLUG} replace />,
    },
    {
      id: 'site-editor',
      path: 'site/:section',
      // O Editor recebe as ações de modelo da cerimonialista por aqui (Modelos RN08), sem
      // depender da feature dela; cada ação decide se aparece.
      element: (
        <SectionTemplateActionsProvider actions={PLANNER_TEMPLATE_ACTIONS}>
          <SiteEditorPage />
        </SectionTemplateActionsProvider>
      ),
    },
    { id: 'songs', path: 'musicas', element: <SongsPage /> },
    // Presentes (F7; decisões 381(11) e 396(4)): a Lista é o índice; Informados, a 2ª aba; a Chave Pix, a 3ª.
    {
      path: 'presentes',
      element: <PresentesLayout />,
      children: [
        { id: 'gifts', index: true, element: <GiftsListPage /> },
        { id: 'gifts-declared', path: 'informados', element: <DeclaredGiftsPage /> },
        { id: 'gifts-pix-key', path: 'chave-pix', element: <CouplePixKeyPage /> },
      ],
    },
    // O formulário do presente é uma página, fora das abas (molde do formulário de grupo).
    { id: 'gifts-new', path: 'presentes/novo', element: <NewGiftPage /> },
    { id: 'gifts-edit', path: 'presentes/:giftId/editar', element: <EditGiftPage /> },
    {
      id: 'gifts-pix-key-history',
      path: 'presentes/chave-pix/historico',
      element: <CouplePixKeyHistoryPage />,
    },
    // Dia do evento (F9; decisões 405 e 459(3)): Mapa de mesas (W1) e Check-in (W4).
    {
      path: 'dia-do-evento',
      element: <EventDayLayout />,
      children: [
        { index: true, element: <Navigate to="mapa" replace /> },
        { id: 'event-day-seating', path: 'mapa', element: <SeatingPage /> },
        { id: 'event-day-check-in', path: 'check-in', element: <LazyCheckInRoute /> },
      ],
    },
    // Cobrança e publicação (E6): Pagamentos, com o item da Sidebar (decisão 322); o Publicar
    // o site entra também pelo Editor, pelo Dashboard e por Envios (E5).
    { id: 'billing', path: 'cobranca', element: <PaymentsPage /> },
    { id: 'billing-publish', path: 'cobranca/publicar', element: <PublishPage /> },
    { id: 'billing-pix', path: 'cobranca/pix', element: <PixPage /> },
    // Mudar a data de saída do ar (E10; 316(2)): o que não cobra; a extensão paga no E11.
    { id: 'billing-end-date', path: 'cobranca/data-de-saida', element: <EndDatePage /> },
    { id: 'collaborators', path: 'colaboradores', element: <CollaboratorsPage /> },
    // Dentro do casamento, as notificações da colaboradora são as dela, de todos os casamentos
    // (Notificações da cerimonialista RN08; decisão 300(6)).
    {
      id: 'notifications',
      path: 'notificacoes',
      element: personal({ couple: <NotificationsPage />, planner: paths.plannerNotifications }),
    },
    {
      id: 'settings-notifications',
      path: 'configuracoes/notificacoes',
      element: personal({
        couple: <NotificationSettingsPage />,
        planner: paths.plannerSettingsNotifications,
      }),
    },
    // Configurações › Casamento (Retenção RN05; A11; E14): o casal exclui; a colaboradora lê
    // que só o casal pode excluir.
    { id: 'settings-wedding', path: 'configuracoes/casamento', element: <WeddingSettingsPage /> },
    // Configurações › Acesso (G1 RN10; decisão 396(3)): aba do casal para Sair de todos os aparelhos.
    {
      id: 'settings-access',
      path: 'configuracoes/acesso',
      element:
        prefix === 'couple' ? (
          <CoupleAccessSettingsPage />
        ) : (
          <Navigate to={paths.plannerSettingsAccess} replace />
        ),
    },
    {
      path: 'envios',
      element: <DeliveriesLayout />,
      children: [
        // Envios abre em Enviar convites (decisão 235).
        { index: true, element: <Navigate to="convites" replace /> },
        { id: 'delivery-invites', path: 'convites', element: <SendPage kind="invite" /> },
        {
          id: 'delivery-save-the-date',
          path: 'save-the-date',
          element: <SendPage kind="save_the_date" />,
        },
        { id: 'delivery-reminder', path: 'lembrete', element: <SendPage kind="reminder" /> },
        { id: 'delivery-deadline', path: 'prazo', element: <DeadlinePage /> },
      ],
    },
    {
      id: 'guest-party-edit',
      path: 'convidados/grupos/:partyId/editar',
      element: <EditPartyPage />,
    },
  ];
  return prefix === 'couple' ? routes : withIdPrefix({ routes, prefix });
}

/** Os ids da área da colaboradora levam o prefixo (os do casal ficam como eram). */
function withIdPrefix({
  routes,
  prefix,
}: {
  routes: RouteObject[];
  prefix: string;
}): RouteObject[] {
  return routes.map((route) => ({
    ...route,
    ...(route.id && { id: `${prefix}-${route.id}` }),
    ...(route.children && { children: withIdPrefix({ routes: route.children, prefix }) }),
  })) as RouteObject[];
}

export const routes: RouteObject[] = [
  {
    element: <AppRoot />,
    children: [
      { path: '/', element: <Navigate to={paths.coupleArea} replace /> },
      { id: 'sign-in', path: paths.signIn, element: <SignInPage /> },
      { id: 'sign-in-confirm', path: paths.signInConfirm, element: <SignInConfirmPage /> },
      { id: 'sign-in-google', path: paths.signInGoogle, element: <SignInGooglePage /> },
      { id: 'invite', path: paths.invite, element: <InvitePage /> },
      { id: 'event-staff-invite', path: paths.eventStaffInvite, element: <EventStaffInvitePage /> },
      { id: 'event-staff-home', path: paths.eventStaffHome, element: <EventStaffHomePage /> },
      {
        id: 'event-staff-wedding',
        path: paths.eventStaffWedding,
        element: <EventStaffArea />,
        children: [
          { id: 'event-staff-check-in', index: true, element: <LazyCheckInRoute staffMode /> },
        ],
      },
      { id: 'profiles', path: paths.profiles, element: <ProfilesPage /> },
      { id: 'sign-up', path: paths.signUp, element: <SignUpPage /> },
      { id: 'planner-sign-up', path: paths.plannerSignUp, element: <PlannerSignUpPage /> },
      // O Backoffice (Backoffice - acesso RN01): o Entrar, o Sem acesso e a área do staff,
      // atrás do guard. As telas chegam do E23 em diante; até lá, a área fica em branco.
      { id: 'admin-sign-in', path: paths.adminSignIn, element: <AdminSignInPage /> },
      { id: 'admin-no-access', path: paths.adminNoAccess, element: <AdminNoAccessPage /> },
      {
        id: 'admin',
        path: paths.adminArea,
        element: <AdminGuard />,
        // As telas chegam do E24 ao E34; até lá, cada rota fica em branco dentro da moldura. As
        // só do Admin mostram ao suporte o "Só o admin acessa…" (RN02; decisão 370).
        children: [
          { id: 'admin-overview', index: true, element: <AdminOverviewPage /> },
          { id: 'admin-weddings', path: 'casamentos', element: <AdminWeddingsPage /> },
          { id: 'admin-wedding', path: 'casamentos/:id', element: <AdminWeddingPage /> },
          {
            id: 'admin-billing',
            path: 'cobranca',
            element: (
              <AdminOnly screen="billing">
                <AdminPaymentsPage />
              </AdminOnly>
            ),
            // O detalhe é um Dialog por cima da lista, no endereço próprio.
            children: [{ id: 'admin-payment', path: ':id', element: <PaymentDialog /> }],
          },
          { id: 'admin-planners', path: 'cerimonialistas', element: <AdminReferrersPage /> },
          {
            id: 'admin-payouts',
            path: 'cerimonialistas/repasses',
            element: (
              <AdminOnly screen="payouts">
                <AdminPayoutsPage />
              </AdminOnly>
            ),
          },
          { id: 'admin-planner', path: 'cerimonialistas/:id', element: <AdminReferrerPage /> },
          {
            id: 'admin-data-requests',
            path: 'pedidos-do-titular',
            element: (
              <AdminOnly screen="dataRequests">
                <AdminDataRequestsPage />
              </AdminOnly>
            ),
          },
          { id: 'admin-log', path: 'log', element: <AdminLogPage /> },
          { id: 'admin-alerts', path: 'alertas', element: <AdminAlertsPage /> },
          {
            id: 'admin-settings',
            path: 'configuracoes',
            element: (
              <AdminOnly screen="settings">
                <AdminSettingsPage />
              </AdminOnly>
            ),
          },
          // Um endereço que não existe dentro de /admin volta à Visão geral (369).
          { id: 'admin-unknown', path: '*', element: <Navigate to={paths.adminArea} replace /> },
        ],
      },
      {
        // O Ver como o casal (E28): as telas do casal em leitura, fora da moldura do Backoffice.
        id: 'support-view',
        path: paths.adminViewAs,
        element: <SupportWeddingArea />,
        children: [
          ...areaRoutes({ prefix: 'support' }),
          { id: 'support-unknown', path: '*', element: <SupportDashboardRedirect /> },
        ],
      },
      {
        id: 'payout-data',
        path: paths.payoutData,
        element: <Navigate to={paths.plannerPayoutData} replace />,
      },
      {
        id: 'payout-data-confirm',
        path: paths.payoutDataConfirm,
        element: <NeutralPixKeyConfirmRedirect />,
      },
      // Rotas de e-mail da chave Pix do casal (G1 RN06–RN10; decisões 381(11), 382(3) e 383(1)).
      {
        id: 'pix-key-confirm',
        path: paths.pixKeyConfirm,
        element: <CouplePixKeyConfirmPage />,
      },
      { id: 'account', path: paths.account, element: <AccountPage /> },
      { id: 'account-deletion', path: paths.accountDeletion, element: <AccountDeletionPage /> },
      {
        id: 'email-change-cancel',
        path: paths.emailChangeCancel,
        element: <CancelEmailChangePage />,
      },
      { id: 'my-data', path: paths.myData, element: <DataDownloadPage /> },
      {
        id: 'pix-key-cancel',
        path: paths.pixKeyCancel,
        element: <CancelPixKeyLinkPage />,
      },
      {
        // A Área do cerimonialista (Cadastro e perfil RN07): a moldura, o Meu perfil e as
        // Configurações (D3). As outras telas chegam nos PRs seguintes; até lá, ficam em
        // branco dentro da moldura (decisões 250(d) e 254).
        id: 'planner-area',
        path: paths.plannerArea,
        element: <PlannerAreaLayout />,
        children: [
          { id: 'planner-area-my-weddings', index: true, element: <MyWeddingsPage /> },
          { id: 'planner-area-new-wedding', path: 'casamentos/novo', element: <NewWeddingPage /> },
          { id: 'planner-area-referral', path: 'link-de-indicacao', element: <ReferralLinkPage /> },
          { id: 'planner-area-templates', path: 'modelos', element: <TemplatesPage /> },
          { id: 'planner-area-commissions', path: 'comissoes', element: <CommissionsPage /> },
          {
            id: 'planner-area-payout-data',
            path: 'dados-para-receber',
            element: <PayoutDataPage />,
          },
          {
            id: 'planner-area-payout-data-history',
            path: 'dados-para-receber/historico',
            element: <PixKeyHistoryPage />,
          },
          {
            id: 'planner-area-payout-data-confirm',
            path: 'dados-para-receber/confirmar',
            element: <PixKeyConfirmPage />,
          },
          {
            id: 'planner-area-notifications',
            path: 'notificacoes',
            element: <PlannerNotificationsPage />,
          },
          { id: 'planner-area-profile', path: 'perfil', element: <PlannerProfilePage /> },
          {
            id: 'planner-area-settings',
            path: 'configuracoes',
            element: <PlannerSettingsLayout />,
            children: [
              { index: true, element: <Navigate to="acesso" replace /> },
              {
                id: 'planner-area-settings-access',
                path: 'acesso',
                element: <PlannerAccessSettingsPage />,
              },
              {
                id: 'planner-area-settings-notifications',
                path: 'notificacoes',
                element: <PlannerNotificationSettingsPage />,
              },
            ],
          },
        ],
      },
      { id: 'session-expired', path: paths.sessionExpired, element: <SessionExpiredPage /> },
      {
        id: 'couple-area',
        path: paths.coupleArea,
        element: <CoupleAreaLayout />,
        children: areaRoutes({ prefix: 'couple' }),
      },
      {
        // A colaboradora dentro do casamento (Colaboradora RN01, RN09): as mesmas telas,
        // com o casamento da rota. A moldura dela (faixa, seletor, Voltar) vem no D5.
        id: 'planner-wedding',
        path: paths.plannerWedding,
        element: <PlannerWeddingArea />,
        children: areaRoutes({ prefix: 'planner' }),
      },
      // Sem página de "não encontrado" no DS: o caminho desconhecido volta para a área.
      { path: '*', element: <Navigate to={paths.coupleArea} replace /> },
    ],
  },
];
