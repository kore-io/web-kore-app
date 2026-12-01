import { StatCard } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { formatCount } from '../overview/overview-texts';
import { TabState } from './tab-state';

/**
 * A aba Números (Backoffice - acesso RN06; Voz, página 07; decisão 395(7)): os totais dos
 * convidados, sem a lista. A API não traz o total de grupos nem as fotos.
 */
export function NumbersTab({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation('admin');
  return (
    <TabState weddingId={weddingId} tab="numbers" loading={t('wedding.loading')}>
      {(numbers) => (
        <div className="kore-admin-wedding__numbers">
          <div className="kore-admin-wedding__cards">
            <StatCard
              label={t('wedding.numbers.guests')}
              value={formatCount(numbers.guestsTotal)}
            />
            <StatCard
              label={t('wedding.numbers.confirmed')}
              value={formatCount(numbers.confirmed)}
            />
            <StatCard label={t('wedding.numbers.declined')} value={formatCount(numbers.declined)} />
            <StatCard label={t('wedding.numbers.pending')} value={formatCount(numbers.pending)} />
          </div>
          <p className="kore-admin-wedding__text">{t('wedding.numbers.note')}</p>
        </div>
      )}
    </TabState>
  );
}
