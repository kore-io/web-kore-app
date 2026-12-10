import { Divider, PageHeader, Tab, Tabs } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useMatch } from 'react-router';
import { useAreaPaths } from '../../app/area';

/**
 * Moldura do Dia do evento (Mapa de mesas e Check-in; decisões 405, 459(3) e 460 #1;
 * molde de PresentesLayout): título "Dia do evento" e as duas abas da área.
 */
export function EventDayLayout() {
  const area = useAreaPaths();
  const { t } = useTranslation('eventDay');
  const onCheckIn = useMatch({ path: area.eventDayCheckIn, end: false }) !== null;

  return (
    <div className="kore-event-day">
      <PageHeader title={t('title')} />
      <div className="kore-event-day__tabs">
        <Tabs aria-label={t('tabs.label')}>
          <Tab asChild current={!onCheckIn}>
            <Link to={area.eventDaySeating}>{t('tabs.seating')}</Link>
          </Tab>
          <Tab asChild current={onCheckIn}>
            <Link to={area.eventDayCheckIn}>{t('tabs.checkIn')}</Link>
          </Tab>
        </Tabs>
        <Divider />
      </div>
      <Outlet />
    </div>
  );
}
