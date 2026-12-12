import { Button, Spinner } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { paths } from '../../../app/paths';
import {
  getMeControllerMeV1QueryKey,
  useMeControllerMeV1,
} from '../../../shared/api/generated/me/me';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { LoadError } from '../../../shared/components/load-error';
import { AccessLayout } from '../../access/components/access-layout';
import { useSignOut } from '../../access/hooks/use-sign-out';
import { EventStaffBeforeWindowScreen, EventStaffStatusScreen } from './event-staff-cards';
import { eventStaffTopbarSwitchAction, partitionEventStaffAccesses } from './event-staff-routing';

/** A resposta de quem perdeu o acesso na equipe (removida, suspensa ou fora da janela; RN07). */
function isWeddingGone(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 404 &&
    apiErrorCode({ error }) === 'WEDDING_NOT_FOUND'
  );
}

/**
 * Qualquer resposta que sinaliza perda de acesso na moldura da equipe:
 * - `404 WEDDING_NOT_FOUND` (quem tem outro perfil continua com sessão; EE RN07);
 * - `401` (quem é só equipe tem a sessão encerrada na API ao perder o acesso; EE RN05, 461, 469).
 */
function isStaffAccessLostError(error: unknown): boolean {
  return isWeddingGone(error) || (error instanceof ApiError && error.status === 401);
}

/**
 * Moldura mínima da equipe do evento (`/equipe/:weddingId`; EE RN05, RN07, RN09 e RN12;
 * Pena 50–54; decisões 460 #9 e 469):
 * - Topbar com o nome do casal ("Ana & Marcos"), ação opcional de volta ("Trocar de perfil" ou
 *   "Trocar de casamento") e "Sair" — sem Sidebar, sem sino, sem aba Mapa nem chave QR;
 * - Escuta global de `404 WEDDING_NOT_FOUND` e `401` no QueryCache e MutationCache (molde
 *   `PlannerWeddingArea`): relê `GET /v1/me` na hora e transiciona imediatamente para a tela
 *   sem dados de suspenso/removido (Pena 51), encerrado (Pena 52) ou antes da janela (Pena 50);
 * - Zero armazenamento local de dados do casamento/convidados.
 */
export function EventStaffArea() {
  const { weddingId = '' } = useParams();
  const { t } = useTranslation('access');
  const { t: tLayout } = useTranslation('layout');
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const me = useMeControllerMeV1();
  const signOut = useSignOut();

  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  const data = me.data;
  const profiles = data?.profiles ?? [];
  const { open } = partitionEventStaffAccesses({ accesses: data?.eventStaffAccesses });
  const access = data?.eventStaffAccesses?.find((item) => item.weddingId === weddingId);

  // Guarda que a pessoa já viu este casamento aberto (e o fim da janela) para que um `401`
  // posterior de só-equipe (RN05, 461, 469) mostre Pena 51 ou 52 em vez de Sessão expirada.
  const [seenOpen, setSeenOpen] = useState<{
    weddingId: string;
    windowEnd: string | null;
  } | null>(null);
  if (
    !signedOut &&
    access?.state === 'open' &&
    (seenOpen?.weddingId !== weddingId || seenOpen.windowEnd !== access.windowEnd)
  ) {
    setSeenOpen({ weddingId, windowEnd: access.windowEnd });
  }
  const hadOpenAccess = seenOpen?.weddingId === weddingId;
  const seenWindowEnd = hadOpenAccess ? seenOpen.windowEnd : null;

  // Sessão encerrada (401) sem ter visto o acesso aberto (ex.: recarregou a aba): vai para
  // Sessão expirada preservando o retorno (EE RN05; decisão 469(1)).
  useEffect(() => {
    if (!signedOut || hadOpenAccess) return;
    const next = `${location.pathname}${location.search}`;
    void navigate(`${paths.sessionExpired}?next=${encodeURIComponent(next)}`, { replace: true });
  }, [signedOut, hadOpenAccess, location.pathname, location.search, navigate]);

  // Escuta global de 404 WEDDING_NOT_FOUND e 401 nas leituras e gravações da equipe (EE RN07, RN09, 469).
  useEffect(() => {
    const meQueryKey = getMeControllerMeV1QueryKey();
    const refreshMe = () => {
      void queryClient.invalidateQueries({ queryKey: meQueryKey });
    };
    const queries = queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        event.query.queryKey[0] !== meQueryKey[0] &&
        isStaffAccessLostError(event.action.error)
      ) {
        refreshMe();
      }
    });
    const mutations = queryClient.getMutationCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        isStaffAccessLostError(event.action.error)
      ) {
        refreshMe();
      }
    });
    return () => {
      queries();
      mutations();
    };
  }, [weddingId, queryClient]);

  // Só-equipe que perdeu o acesso depois de já estar dentro da moldura recebe 401 da API
  // (decisão 469(1)): mostra Pena 52 se o fim da janela já passou, ou Pena 51 nos demais casos.
  if (signedOut && hadOpenAccess) {
    const checkedAt = me.errorUpdatedAt || me.dataUpdatedAt;
    const windowHasEnded = seenWindowEnd !== null && new Date(seenWindowEnd).getTime() <= checkedAt;
    return (
      <EventStaffStatusScreen
        title={t(
          windowHasEnded ? 'eventStaffSession.endedTitle' : 'eventStaffSession.suspendedTitle',
        )}
        description={t(
          windowHasEnded
            ? 'eventStaffSession.endedDescription'
            : 'eventStaffSession.suspendedDescription',
        )}
        onSignOut={signOut}
      />
    );
  }

  if (me.isError && !signedOut) {
    return (
      <AccessLayout showLegal={false}>
        <LoadError onRetry={() => void me.refetch()} />
      </AccessLayout>
    );
  }

  if (me.isPending || signedOut || !data) {
    return (
      <AccessLayout showLegal={false}>
        <div className="kore-event-staff-session__loading">
          <Spinner label={t('eventStaffSession.loading')} />
        </div>
      </AccessLayout>
    );
  }

  const switchProfile =
    profiles.length > 0 ? () => void navigate(paths.profiles, { replace: true }) : undefined;

  if (!access) {
    const windowHasEnded =
      seenWindowEnd !== null && new Date(seenWindowEnd).getTime() <= me.dataUpdatedAt;
    return (
      <EventStaffStatusScreen
        title={t(
          windowHasEnded ? 'eventStaffSession.endedTitle' : 'eventStaffSession.suspendedTitle',
        )}
        description={t(
          windowHasEnded
            ? 'eventStaffSession.endedDescription'
            : 'eventStaffSession.suspendedDescription',
        )}
        accountOrigin={{ staffHome: true }}
        onSignOut={signOut}
        {...(switchProfile && { onSwitchProfile: switchProfile })}
      />
    );
  }

  if (access.state === 'suspended') {
    return (
      <EventStaffStatusScreen
        title={t('eventStaffSession.suspendedTitle')}
        description={t('eventStaffSession.suspendedDescription')}
        accountOrigin={{ staffWeddingId: weddingId }}
        onSignOut={signOut}
        {...(switchProfile && { onSwitchProfile: switchProfile })}
      />
    );
  }

  if (access.state === 'upcoming') {
    return (
      <EventStaffBeforeWindowScreen
        access={access}
        accountOrigin={{ staffWeddingId: weddingId }}
        onSignOut={signOut}
        {...(switchProfile && { onSwitchProfile: switchProfile })}
      />
    );
  }

  const switchAction = eventStaffTopbarSwitchAction({
    profileCount: profiles.length,
    openCount: open.length,
  });

  return (
    <div className="kore-event-staff-area">
      <header className="kore-event-staff-area__topbar">
        <h1 className="kore-event-staff-area__title">{access.wedding.names}</h1>
        <div className="kore-event-staff-area__actions">
          {switchAction === 'switch_profile' && (
            <Button
              type="button"
              variant="ghost"
              className="kore-event-staff-area__action"
              onClick={() => void navigate(paths.profiles)}
            >
              {t('eventStaffSession.switchProfile')}
            </Button>
          )}
          {switchAction === 'switch_wedding' && (
            <Button
              type="button"
              variant="ghost"
              className="kore-event-staff-area__action"
              onClick={() => void navigate(paths.eventStaffHome)}
            >
              {t('eventStaffSession.switchWedding')}
            </Button>
          )}
          {/* Quem é só equipe não tem Configurações › Acesso (Conta RN01; 501(9) e 502(2)). */}
          <Button
            type="button"
            variant="ghost"
            className="kore-event-staff-area__action"
            onClick={() => void navigate(paths.account, { state: { staffWeddingId: weddingId } })}
          >
            {tLayout('myAccount')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="kore-event-staff-area__action"
            onClick={signOut}
          >
            {t('eventStaffSession.signOut')}
          </Button>
        </div>
      </header>
      <main className="kore-event-staff-area__main">
        <Outlet />
      </main>
    </div>
  );
}
