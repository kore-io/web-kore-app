import { Spinner } from '@kore-io/design';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';

// Carrega o Check-in (e o leitor de QR / jsqr) em chunk separado, só nesta rota (408(4), 459(2)).
const CheckInPage = lazy(() => import('./check-in-page'));

export function LazyCheckInRoute({ staffMode = false }: { staffMode?: boolean }) {
  const { t } = useTranslation('eventDay');
  return (
    <Suspense
      fallback={
        <div className="kore-check-in__loading">
          <Spinner label={t('checkIn.loading')} />
        </div>
      }
    >
      <CheckInPage staffMode={staffMode} />
    </Suspense>
  );
}
