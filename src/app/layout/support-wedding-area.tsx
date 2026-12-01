import { Button, NavItem, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { Settings } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useMatch,
  useNavigate,
  useParams,
} from 'react-router';
import { useSignOut } from '../../features/access/hooks/use-sign-out';
import { menuUser } from '../../features/access/session-user';
import { BlockedBanner } from '../../features/billing/lifecycle/blocked';
import { DeletionBanner } from '../../features/billing/lifecycle/deletion';
import { LifecycleBadge, LifecycleBanner } from '../../features/billing/lifecycle/lifecycle-banner';
import { useSupportSessionsControllerEndV1 } from '../../shared/api/generated/admin/admin';
import { getMeControllerMeV1QueryKey, useMeControllerMeV1 } from '../../shared/api/generated/me/me';
import type { MeResponse, MeSupportSessionResponse } from '../../shared/api/generated/model';
import { useSiteControllerGetV1 } from '../../shared/api/generated/site/site';
import { ApiError, apiErrorCode, onSupportSessionEnded } from '../../shared/api/http-client';
import { LoadError, LoadErrorNotice } from '../../shared/components/load-error';
import { areaPaths, AreaProvider, supportViewBase, type Area } from '../area';
import { paths } from '../paths';
import { AppShell } from './app-shell';
import { WeddingNavigation } from './wedding-navigation';

/**
 * A sessão como a área precisa. TODO(api:sync): o `supportSessionId` no /me é o item 11 das
 * dúvidas do E28; sem ele, o Sair não tem como pedir o fim.
 */
type ViewedSession = MeSupportSessionResponse & { supportSessionId: string };

/** A leitura do casamento recusada: a sessão pode ter acabado em outra aba. */
function mayHaveEnded(error: unknown): boolean {
  const code = apiErrorCode({ error });
  return code === 'ACTION_NOT_ALLOWED' || code === 'WEDDING_NOT_FOUND';
}

/**
 * O Ver como o casal (`/admin/ver-como/:weddingId`; Backoffice - acesso RN08; Voz, página 09;
 * decisões 316(12) e 403): as telas do casal em leitura, para o staff com a sessão de suporte
 * aberta neste casamento.
 * - A faixa "Você está vendo como Ana e Marcos · Somente leitura" com o Sair, presa no alto.
 * - A Topbar com o casal e o selo, sem sino; o Menu do usuário do staff, só com Sair.
 * - Sem a sessão (endereço salvo) ou com a de outro casamento: o detalhe, sem Toast.
 * - O fim: o Sair, o automático (30 minutos sem uso ou 2 horas) ou em outra aba; nos três, o
 *   Toast e a volta ao detalhe.
 */
export function SupportWeddingArea() {
  const { weddingId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t } = useTranslation('layout');
  const { showToast } = useToast();
  // Ao voltar à aba, o /me diz se a sessão acabou em outra.
  const me = useMeControllerMeV1({ query: { retry: false, refetchOnWindowFocus: true } });
  const role = me.data?.user.platformRole;
  const staff = role === 'admin' || role === 'support';
  const session = me.data?.supportSession;
  const open = staff && session?.weddingId === weddingId ? (session as ViewedSession) : null;
  const detail = paths.adminWedding.replace(':id', encodeURIComponent(weddingId));
  /** A área já mostrou a sessão: se ela sumir, acabou em outro lugar. */
  const seen = useRef(false);
  /** A saída já tem destino: nada mais avisa nem navega. */
  const leaving = useRef(false);

  useEffect(() => {
    if (open) {
      seen.current = true;
      return;
    }
    if (leaving.current || !staff || me.isFetching) return;
    leaving.current = true;
    if (seen.current) showToast({ tone: 'success', message: t('supportView.ended') });
    void navigate(detail, { replace: true });
  }, [open, staff, me.isFetching, detail, navigate, showToast, t]);

  useEffect(
    () =>
      onSupportSessionEnded((reason) => {
        if (leaving.current) return;
        leaving.current = true;
        // O fim automático interrompe o que o staff fazia.
        showToast({ tone: 'danger', message: t(`supportView.${reason}`) });
        void navigate(detail, { replace: true });
        void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
      }),
    [detail, navigate, queryClient, showToast, t],
  );

  useEffect(() => {
    const reread = (error: unknown) => {
      if (!mayHaveEnded(error)) return;
      void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
    };
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') reread(event.action.error);
    });
  }, [queryClient]);

  if (me.error instanceof ApiError && me.error.status === 401) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`${paths.adminSignIn}?next=${encodeURIComponent(next)}`} replace />;
  }
  if (me.isError && !me.data) return <LoadError onRetry={() => void me.refetch()} />;
  if (me.data && !staff) return <Navigate to={paths.adminNoAccess} replace />;
  if (!me.data || !open) return null;

  const area: Area = {
    base: supportViewBase({ weddingId }),
    weddingId,
    kind: 'planner',
    support: true,
  };
  return (
    <AreaProvider area={area}>
      <SupportShell
        user={me.data.user}
        session={open}
        onLeave={() => {
          leaving.current = true;
        }}
        onEnded={() => {
          showToast({ tone: 'success', message: t('supportView.ended') });
          void navigate(detail, { replace: true });
          void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
        }}
      />
    </AreaProvider>
  );
}

/** A moldura com o casal visto; as telas esperam o site, que dá a data e o fuso. */
function SupportShell({
  user,
  session,
  onLeave,
  onEnded,
}: {
  user: MeResponse['user'];
  session: ViewedSession;
  /** Antes do logout, que limpa o /me: a área não trata isso como o fim da sessão. */
  onLeave: () => void;
  onEnded: () => void;
}) {
  const { t } = useTranslation('layout');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const signOut = useSignOut({ to: paths.adminSignIn });
  const { weddingId, lifecycle, supportSessionId } = session;
  const area = areaPaths(supportViewBase({ weddingId }));
  const onSettings = useMatch({ path: area.settingsWedding, end: false }) !== null;
  const site = useSiteControllerGetV1(weddingId);
  const songQuestion = site.data?.songQuestion as { enabled?: boolean } | undefined;
  const source = {
    lifecycle,
    eventDate: site.data?.eventDate ?? null,
    timezone: site.data?.timezone ?? null,
  };
  const end = useSupportSessionsControllerEndV1({
    mutation: {
      onSuccess: () => {
        onLeave();
        onEnded();
      },
      onError: (error: unknown) => {
        // Já tinha acabado: vale como saído.
        if (error instanceof ApiError && error.status === 404) {
          onLeave();
          onEnded();
          return;
        }
        showToast({
          tone: 'danger',
          message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
        });
      },
    },
  });
  const [first = '', second = ''] = session.partnerNames;
  return (
    <AppShell
      topBanner={
        <div className="kore-support-banner">
          <p className="kore-support-banner__text">{t('supportView.banner', { first, second })}</p>
          <Button
            variant="secondary"
            disabled={end.isPending}
            aria-busy={end.isPending || undefined}
            onClick={() => end.mutate({ id: supportSessionId })}
          >
            {t('supportView.exit')}
          </Button>
        </div>
      }
      title={session.coupleNames}
      {...(site.data && { status: <LifecycleBadge source={source} /> })}
      user={menuUser({ user })}
      userMenuGroups={[
        [
          {
            id: 'sign-out',
            label: t('signOut'),
            onSelect: () => {
              onLeave();
              signOut();
            },
          },
        ],
      ]}
      navigation={
        <>
          <WeddingNavigation area={area} songsEnabled={songQuestion?.enabled === true} />
          <NavItem asChild icon={<Settings />} current={onSettings}>
            <Link to={area.settingsWedding}>{t('settings')}</Link>
          </NavItem>
        </>
      }
    >
      {lifecycle.blocked && <BlockedBanner />}
      <DeletionBanner weddingId={weddingId} lifecycle={lifecycle} audience="planner" />
      <LifecycleBanner source={source} audience="planner" />
      {site.data ? (
        <Outlet />
      ) : (
        site.isError && <LoadErrorNotice onRetry={() => void site.refetch()} />
      )}
    </AppShell>
  );
}
