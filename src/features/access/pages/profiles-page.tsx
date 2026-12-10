import { CalendarCheck, LayoutDashboard, Users } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadError } from '../../../shared/components/load-error';
import { EventStaffWeddingCard } from '../../event-day/staff/event-staff-cards';
import { AccessLayout } from '../components/access-layout';
import { ProfileOption } from '../components/profile-option';
import { ProfilesStep } from '../components/profiles-step';
import { useProfiles } from '../hooks/use-profiles';
import { useSignOut } from '../hooks/use-sign-out';
import { plannerProfileDescription, weddingProfileDescription } from '../profile-texts';

/** Seleção de perfil (/perfis; Acessos, Penpot; EE RN12; Pena 53): com perfis, a escolha (+ "Casamentos de hoje" acima quando há acesso aberto); sem perfil, os dois começos. */
export function ProfilesPage() {
  const { t } = useTranslation('access');
  const profiles = useProfiles();
  const signOut = useSignOut();
  const todayId = useId();
  const chooseId = useId();

  if (profiles.failed) {
    return (
      <AccessLayout showLegal={false}>
        <LoadError onRetry={profiles.retry} />
      </AccessLayout>
    );
  }
  if (profiles.loading || !profiles.me) return null;

  const { me, couple, planner, lastUsed, openEventStaff } = profiles;
  const highlight = (profile: string) =>
    lastUsed === profile ? { highlightLabel: t('profiles.lastUsed') } : {};

  if (profiles.profiles.length === 0) {
    return (
      <AccessLayout showLegal={false}>
        <ProfilesStep
          title={t('profiles.noneTitle')}
          description={t('profiles.noneDescription', { email: me.user.email })}
          onUseAnotherAccount={signOut}
        >
          <ProfileOption
            icon={<CalendarCheck strokeWidth={1.75} />}
            title={t('profiles.createWedding')}
            description={t('profiles.createWeddingDescription')}
            onSelect={profiles.createWedding}
          />
          <ProfileOption
            icon={<Users strokeWidth={1.75} />}
            title={t('profiles.partner')}
            description={t('profiles.partnerDescription')}
            onSelect={profiles.partnership}
          />
        </ProfilesStep>
      </AccessLayout>
    );
  }

  const name = me.user.name?.trim().split(/\s+/)[0] ?? me.user.email;
  const profileCards = (
    <>
      {profiles.profiles.includes('planner') && planner && (
        <ProfileOption
          icon={<LayoutDashboard strokeWidth={1.75} />}
          title={t('profiles.planner')}
          description={plannerProfileDescription({
            t,
            organization: planner.organization,
            weddingCount: planner.weddingsCount,
          })}
          {...highlight('planner')}
          onSelect={() => profiles.choose({ profile: 'planner' })}
        />
      )}
      {profiles.profiles.includes('couple') && couple && (
        <ProfileOption
          icon={<CalendarCheck strokeWidth={1.75} />}
          title={t('profiles.weddingTitle', { couple: couple.weddingName })}
          description={weddingProfileDescription({
            t,
            ...(couple.eventDate && { isoDate: couple.eventDate }),
            ...(couple.city && { city: couple.city }),
            ...(couple.state && { state: couple.state }),
          })}
          {...highlight('couple')}
          onSelect={() => profiles.choose({ profile: 'couple' })}
        />
      )}
    </>
  );

  if (openEventStaff.length > 0) {
    return (
      <AccessLayout showLegal={false}>
        <div className="kore-sign-in">
          <section className="kore-event-staff-session__section" aria-labelledby={todayId}>
            <div className="kore-sign-in__heading">
              <h1 id={todayId} className="kore-sign-in__title">
                {t('eventStaffSession.todayTitle')}
              </h1>
              <p className="kore-sign-in__description">{t('eventStaffSession.todayDescription')}</p>
            </div>
            <div className="kore-profiles">
              {openEventStaff.map((access) => (
                <EventStaffWeddingCard
                  key={access.weddingId}
                  access={access}
                  onSelect={() => profiles.openEventStaffWedding({ weddingId: access.weddingId })}
                />
              ))}
            </div>
          </section>

          <section className="kore-sign-in" aria-labelledby={chooseId}>
            <div className="kore-sign-in__heading">
              <h2 id={chooseId} className="kore-event-staff-session__section-title">
                {t('profiles.chooseTitle')}
              </h2>
              {profiles.profiles.length > 1 && (
                <p className="kore-sign-in__description">
                  {t('profiles.chooseDescription', { name })}
                </p>
              )}
            </div>
            <div className="kore-profiles">{profileCards}</div>
          </section>

          <div className="kore-sign-in__links">
            <button
              type="button"
              className="kore-sign-in__link kore-sign-in__link--standalone"
              onClick={signOut}
            >
              {t('profiles.useAnotherAccount')}
            </button>
          </div>
        </div>
      </AccessLayout>
    );
  }

  return (
    <AccessLayout showLegal={false}>
      <ProfilesStep
        title={t('profiles.chooseTitle')}
        description={t('profiles.chooseDescription', { name })}
        onUseAnotherAccount={signOut}
      >
        {profileCards}
      </ProfilesStep>
    </AccessLayout>
  );
}
