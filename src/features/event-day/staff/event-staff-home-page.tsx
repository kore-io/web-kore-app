import { Badge, Button, Spinner } from '@kore-io/design';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { eventStaffWeddingPath, paths } from '../../../app/paths';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { ApiError } from '../../../shared/api/http-client';
import { LoadError } from '../../../shared/components/load-error';
import { AccessLayout } from '../../access/components/access-layout';
import { useSignOut } from '../../access/hooks/use-sign-out';
import { weddingProfileDescription } from '../../access/profile-texts';
import { formatEventWindowPoint } from '../../collaborators/event-staff-texts';
import {
  EventStaffBeforeWindowScreen,
  EventStaffStatusScreen,
  EventStaffWeddingCard,
} from './event-staff-cards';
import { partitionEventStaffAccesses } from './event-staff-routing';

/**
 * Rota `/equipe` (EE RN05 e RN12; Pena 50–53; decisões 407(2), 417(1) e 459(7)):
 * - só-equipe com 1 casamento aberto → redireciona direto a `/equipe/:weddingId`;
 * - > 1 casamento aberto → "Casamentos de hoje";
 * - sem aberto, com 1 `upcoming` → "Antes da janela" (Pena 50);
 * - sem aberto, com > 1 `upcoming` → cartões em ordem de abertura + Sair (459(7));
 * - só `suspended` → "Seu acesso não está disponível" sem motivo nem dados (Pena 51);
 * - encerrado / sem acesso válido → "O acesso à equipe do evento terminou" (Pena 52).
 */
export function EventStaffHomePage() {
  const { t } = useTranslation('access');
  const navigate = useNavigate();
  const me = useMeControllerMeV1();
  const signOut = useSignOut();

  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  const data = me.data;
  const profiles = data?.profiles ?? [];
  const { open, upcoming, suspended } = partitionEventStaffAccesses({
    accesses: data?.eventStaffAccesses,
  });
  const singleStaffOnlyOpen =
    data !== undefined && profiles.length === 0 && open.length === 1 ? open[0] : undefined;

  useEffect(() => {
    if (signedOut) {
      void navigate(`${paths.signIn}?next=${encodeURIComponent(paths.eventStaffHome)}`, {
        replace: true,
      });
    } else if (singleStaffOnlyOpen) {
      void navigate(eventStaffWeddingPath({ weddingId: singleStaffOnlyOpen.weddingId }), {
        replace: true,
      });
    }
  }, [signedOut, singleStaffOnlyOpen, navigate]);

  if (me.isError && !signedOut) {
    return (
      <AccessLayout showLegal={false}>
        <LoadError onRetry={() => void me.refetch()} />
      </AccessLayout>
    );
  }

  if (me.isPending || signedOut || !data || singleStaffOnlyOpen) {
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

  if (open.length > 0) {
    return (
      <AccessLayout showLegal={false}>
        <div className="kore-sign-in">
          <div className="kore-sign-in__heading">
            <h1 className="kore-sign-in__title">{t('eventStaffSession.todayTitle')}</h1>
            <p className="kore-sign-in__description">{t('eventStaffSession.todayDescription')}</p>
          </div>
          <div className="kore-profiles">
            {open.map((access) => (
              <EventStaffWeddingCard
                key={access.weddingId}
                access={access}
                onSelect={() =>
                  void navigate(eventStaffWeddingPath({ weddingId: access.weddingId }))
                }
              />
            ))}
          </div>
          <div className="kore-event-staff-session__actions">
            {switchProfile && (
              <Button
                type="button"
                size="lg"
                variant="secondary"
                className="kore-sign-in__submit"
                onClick={switchProfile}
              >
                {t('eventStaffSession.switchProfile')}
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              variant={switchProfile ? 'ghost' : 'secondary'}
              className="kore-sign-in__submit"
              onClick={signOut}
            >
              {t('eventStaffSession.signOut')}
            </Button>
          </div>
        </div>
      </AccessLayout>
    );
  }

  if (upcoming.length === 1 && upcoming[0]) {
    return (
      <EventStaffBeforeWindowScreen
        access={upcoming[0]}
        onSignOut={signOut}
        {...(switchProfile && { onSwitchProfile: switchProfile })}
      />
    );
  }

  if (upcoming.length > 1) {
    const now = new Date();
    return (
      <AccessLayout showLegal={false}>
        <div className="kore-sign-in">
          <div className="kore-sign-in__heading">
            <h1 className="kore-sign-in__title">{t('eventStaffSession.upcomingListTitle')}</h1>
          </div>
          <ul className="kore-event-staff-session__upcoming-list">
            {upcoming.map((access) => {
              const details = weddingProfileDescription({
                t,
                ...(access.wedding.eventDate !== null && { isoDate: access.wedding.eventDate }),
                ...(access.wedding.city !== null && { city: access.wedding.city }),
                ...(access.wedding.state !== null && { state: access.wedding.state }),
              });
              const opensText = access.windowStart
                ? t('eventStaffSession.beforeWindowTitle', {
                    start: formatEventWindowPoint({
                      at: access.windowStart,
                      timezone: access.wedding.timezone,
                      withAs: true,
                      now,
                    }),
                  })
                : t('eventStaffSession.upcomingNoDate');
              return (
                <li key={access.weddingId} className="kore-event-staff-session__upcoming-card">
                  <div className="kore-event-staff-session__upcoming-header">
                    <span className="kore-event-staff-session__upcoming-couple">
                      {access.wedding.names}
                    </span>
                    <Badge tone="neutral">{t('eventStaffSession.badge')}</Badge>
                  </div>
                  <p className="kore-event-staff-session__upcoming-meta">{details}</p>
                  <p className="kore-event-staff-session__upcoming-opens">{opensText}</p>
                </li>
              );
            })}
          </ul>
          <div className="kore-event-staff-session__actions">
            {switchProfile && (
              <Button
                type="button"
                size="lg"
                variant="secondary"
                className="kore-sign-in__submit"
                onClick={switchProfile}
              >
                {t('eventStaffSession.switchProfile')}
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              variant={switchProfile ? 'ghost' : 'secondary'}
              className="kore-sign-in__submit"
              onClick={signOut}
            >
              {t('eventStaffSession.signOut')}
            </Button>
          </div>
        </div>
      </AccessLayout>
    );
  }

  if (suspended.length > 0) {
    return (
      <EventStaffStatusScreen
        title={t('eventStaffSession.suspendedTitle')}
        description={t('eventStaffSession.suspendedDescription')}
        onSignOut={signOut}
        {...(switchProfile && { onSwitchProfile: switchProfile })}
      />
    );
  }

  return (
    <EventStaffStatusScreen
      title={t('eventStaffSession.endedTitle')}
      description={t('eventStaffSession.endedDescription')}
      onSignOut={signOut}
      {...(switchProfile && { onSwitchProfile: switchProfile })}
    />
  );
}
