import { Badge } from '@kore-io/design';
import { CalendarCheck, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { MeEventStaffAccessResponse } from '../../../shared/api/generated/model';
import type { AccountOrigin } from '../../account/account-origin';
import { AccessLayout } from '../../access/components/access-layout';
import { weddingProfileDescription } from '../../access/profile-texts';
import { formatEventWindowPoint } from '../../collaborators/event-staff-texts';
import { coupleSentenceName } from './event-staff-routing';
import { EventStaffSessionActions } from './event-staff-session-actions';

/**
 * Cartão de um casamento aberto em "Casamentos de hoje" (Pena 53; EE RN12): mesmo molde do
 * `ProfileOption`, com o selo "Equipe do evento" e alvo de toque ≥ 44 px.
 */
export function EventStaffWeddingCard({
  access,
  onSelect,
}: {
  access: MeEventStaffAccessResponse;
  onSelect: () => void;
}) {
  const { t } = useTranslation('access');
  const details = weddingProfileDescription({
    t,
    ...(access.wedding.eventDate !== null && { isoDate: access.wedding.eventDate }),
    ...(access.wedding.city !== null && { city: access.wedding.city }),
    ...(access.wedding.state !== null && { state: access.wedding.state }),
  });

  return (
    <button type="button" className="kore-profile-option" onClick={onSelect}>
      <span className="kore-profile-option__icon" aria-hidden="true">
        <CalendarCheck strokeWidth={1.75} />
      </span>
      <span className="kore-profile-option__text">
        <span className="kore-profile-option__title kore-event-staff-session__wrap">
          {access.wedding.names}
        </span>{' '}
        <span className="kore-profile-option__description kore-event-staff-session__wrap">
          {details}
        </span>{' '}
        <Badge tone="neutral" className="kore-profile-option__badge">
          {t('eventStaffSession.badge')}
        </Badge>
      </span>
      <ChevronRight
        className="kore-profile-option__chevron"
        aria-hidden="true"
        strokeWidth={1.75}
      />
    </button>
  );
}

/**
 * Tela de estado fora da janela / suspenso / encerrado da equipe (Pena 50, 51 e 52; EE RN05,
 * RN07 e RN12): sem nenhum dado de convidado e com ação "Sair".
 */
export function EventStaffStatusScreen({
  title,
  description,
  accountOrigin,
  onSignOut,
  onSwitchProfile,
}: {
  title: string;
  description: string;
  accountOrigin?: AccountOrigin;
  onSignOut: () => void;
  onSwitchProfile?: () => void;
}) {
  return (
    <AccessLayout showLegal={false}>
      <div className="kore-sign-in">
        <div className="kore-sign-in__heading">
          <h1 className="kore-sign-in__title kore-event-staff-session__wrap">{title}</h1>
          <p className="kore-sign-in__description kore-event-staff-session__wrap">{description}</p>
        </div>
        <EventStaffSessionActions
          onSignOut={onSignOut}
          {...(accountOrigin && { accountOrigin })}
          {...(onSwitchProfile && { onSwitchProfile })}
        />
      </div>
    </AccessLayout>
  );
}

/** Tela "Antes da janela" para um acesso `upcoming` (Pena 50; EE RN05 e RN12). */
export function EventStaffBeforeWindowScreen({
  access,
  accountOrigin,
  onSignOut,
  onSwitchProfile,
  now = new Date(),
}: {
  access: MeEventStaffAccessResponse;
  accountOrigin?: AccountOrigin;
  onSignOut: () => void;
  onSwitchProfile?: () => void;
  now?: Date;
}) {
  const { t } = useTranslation('access');
  const couple = coupleSentenceName({ names: access.wedding.names });
  const details = weddingProfileDescription({
    t,
    ...(access.wedding.eventDate !== null && { isoDate: access.wedding.eventDate }),
    ...(access.wedding.city !== null && { city: access.wedding.city }),
    ...(access.wedding.state !== null && { state: access.wedding.state }),
  });

  if (access.windowStart) {
    const start = formatEventWindowPoint({
      at: access.windowStart,
      timezone: access.wedding.timezone,
      withAs: true,
      now,
    });
    return (
      <EventStaffStatusScreen
        title={t('eventStaffSession.beforeWindowTitle', { start })}
        description={t('eventStaffSession.beforeWindowDescription', { couple, details })}
        onSignOut={onSignOut}
        {...(accountOrigin && { accountOrigin })}
        {...(onSwitchProfile && { onSwitchProfile })}
      />
    );
  }

  return (
    <EventStaffStatusScreen
      title={t('eventStaffSession.beforeWindowNoDateTitle')}
      description={t('eventStaffSession.beforeWindowNoDateDescription', { couple })}
      onSignOut={onSignOut}
      {...(accountOrigin && { accountOrigin })}
      {...(onSwitchProfile && { onSwitchProfile })}
    />
  );
}
