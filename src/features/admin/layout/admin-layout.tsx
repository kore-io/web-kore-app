import { IconButton, Input, Logo, NavItem } from '@kore-io/design';
import {
  CreditCard,
  FileText,
  Heart,
  LayoutDashboard,
  Search,
  Settings,
  TriangleAlert,
  Users,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useMatch, useNavigate } from 'react-router';
import { AppShell } from '../../../app/layout/app-shell';
import { paths } from '../../../app/paths';
import { useAdminInsightsControllerAlertsV1 } from '../../../shared/api/generated/admin/admin';
import type { MeResponse } from '../../../shared/api/generated/model';
import { menuUser } from '../../access/session-user';
import { useSignOut } from '../../access/hooks/use-sign-out';

/** O papel de quem opera (RN02): o Admin faz tudo; o suporte não vê Cobrança nem Configurações. */
export type StaffRole = 'admin' | 'support';

/**
 * A moldura do Backoffice (Backoffice - acesso RN02 e RN03; Navegação do Backoffice; Voz,
 * Backoffice; decisões 67, 230 D17 e 361, sem o Penpot), no molde do app (o `AppShell`):
 * - a Sidebar por papel: o Admin com Visão geral · Casamentos · Cerimonialistas · Cobrança ·
 *   Log da aplicação · Alertas · Configurações (7, sem Vendedores) e o suporte sem Cobrança e
 *   Configurações (5); no tablet e no celular, o drawer;
 * - a Topbar com "Backoffice", a busca global (a busca chega no E29), o contador de alertas
 *   abertos (leva a Alertas) e o Menu do usuário com o papel (Admin ou Suporte) e Sair, que
 *   volta ao Entrar do Backoffice. Sem sino e sem seletor de casamento (Voz).
 */
export function AdminLayout({ me, children }: { me: MeResponse; children: ReactNode }) {
  const { t } = useTranslation('admin');
  const { t: tCommon } = useTranslation('common');
  const navigate = useNavigate();
  const signOut = useSignOut({ to: paths.adminSignIn });
  const role: StaffRole = me.user.platformRole === 'admin' ? 'admin' : 'support';
  // O contador da Topbar: os alertas abertos, relidos a cada minuto com a aba visível.
  const alerts = useAdminInsightsControllerAlertsV1(
    { status: 'open' },
    { query: { refetchInterval: 60_000, refetchIntervalInBackground: false } },
  );
  const openCount = alerts.data?.openCount ?? 0;
  const current = {
    overview: useMatch({ path: paths.adminArea, end: true }) !== null,
    weddings: useMatch({ path: paths.adminWeddings, end: false }) !== null,
    planners: useMatch({ path: paths.adminPlanners, end: false }) !== null,
    billing: useMatch({ path: paths.adminBilling, end: false }) !== null,
    log: useMatch({ path: paths.adminLog, end: false }) !== null,
    alerts: useMatch({ path: paths.adminAlerts, end: false }) !== null,
    settings: useMatch({ path: paths.adminSettings, end: false }) !== null,
  };

  const item = (key: keyof typeof current, to: string, icon: ReactNode) => (
    <NavItem asChild icon={icon} current={current[key]}>
      <Link to={to}>{t(`nav.${key}`)}</Link>
    </NavItem>
  );

  return (
    <AppShell
      title={
        <span className="kore-admin-shell__title">
          {/* No tablet e no celular, o logo antes de "Backoffice" (Voz). */}
          <span className="kore-admin-shell__logo">
            <Logo label={tCommon('appName')} />
          </span>
          <span>{t('shell.title')}</span>
        </span>
      }
      user={menuUser({ user: me.user })}
      activeProfile={t(`shell.roles.${role}`)}
      userMenuGroups={[[{ id: 'sign-out', label: t('shell.signOut'), onSelect: signOut }]]}
      actionsStart={
        <>
          <form
            role="search"
            className="kore-admin-shell__search"
            // A busca global (RN03) chega no E29; até lá, o campo não busca.
            onSubmit={(event) => event.preventDefault()}
          >
            <Input
              type="search"
              aria-label={t('shell.search.label')}
              placeholder={t('shell.search.placeholder')}
              className="kore-admin-shell__search-wide"
            />
            <Input
              type="search"
              aria-label={t('shell.search.label')}
              placeholder={t('shell.search.placeholderShort')}
              className="kore-admin-shell__search-short"
            />
          </form>
          <span className="kore-admin-shell__search-button">
            <IconButton
              icon={<Search size={20} strokeWidth={1.75} />}
              label={t('shell.search.label')}
            />
          </span>
          <IconButton
            icon={<TriangleAlert size={20} strokeWidth={1.75} />}
            label={openCount > 0 ? t('shell.alerts', { count: openCount }) : t('shell.alertsNone')}
            count={openCount}
            onClick={() => void navigate(paths.adminAlerts)}
          />
        </>
      }
      navigation={
        <>
          {item('overview', paths.adminArea, <LayoutDashboard />)}
          {item('weddings', paths.adminWeddings, <Heart />)}
          {item('planners', paths.adminPlanners, <Users />)}
          {role === 'admin' && item('billing', paths.adminBilling, <CreditCard />)}
          {item('log', paths.adminLog, <FileText />)}
          {item('alerts', paths.adminAlerts, <TriangleAlert />)}
          {role === 'admin' && item('settings', paths.adminSettings, <Settings />)}
        </>
      }
    >
      {children}
    </AppShell>
  );
}
