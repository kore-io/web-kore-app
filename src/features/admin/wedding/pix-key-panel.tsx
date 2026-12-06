import { useTranslation } from 'react-i18next';
import type { AdminWeddingGeneralResponse } from '../../../shared/api/generated/model';
import { Panel } from '../../../shared/components/panel';
import { dayAndTimeIn } from '../../../shared/date-texts';
import { PixKeyHistoryTable } from '../../gifts/pix-key/pix-key-history-table';
import { ActiveKeyDetails } from '../../gifts/pix-key/pix-key-shown';
import { BRASILIA } from './wedding-texts';

/**
 * A Chave Pix no Geral do detalhe (Backoffice - acesso RN06; Chave Pix do casal RN12;
 * decisões 379(a), 380(2) e 437(1) a (3)): o Admin vê a chave mascarada, o titular, a cidade
 * e o histórico; o suporte, só a troca em andamento. O que a API não manda não aparece.
 */
export function PixKeyPanel({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const { t: tGifts } = useTranslation('gifts');
  const { pixKey, pixKeyChangeInProgressUntil: until } = wedding;
  if (!pixKey && !until) return null;
  const changing = until && (
    <p className="kore-admin-wedding__text">
      {t('wedding.pixKey.changing', { date: dayAndTimeIn({ at: until, timezone: BRASILIA }).date })}
    </p>
  );
  return (
    <Panel title={t('wedding.pixKey.title')}>
      {pixKey &&
        (pixKey.current ? (
          <ActiveKeyDetails item={pixKey.current} />
        ) : (
          <p className="kore-admin-wedding__text">{t('wedding.pixKey.none')}</p>
        ))}
      {changing}
      {pixKey && (
        <div className="kore-admin-wedding__pix-history">
          <h3 className="kore-admin-wedding__name">{tGifts('pixKey.history.title')}</h3>
          {pixKey.history.length === 0 ? (
            <p className="kore-admin-wedding__text">{tGifts('pixKey.history.empty')}</p>
          ) : (
            <PixKeyHistoryTable items={pixKey.history} timezone={BRASILIA} wide />
          )}
        </div>
      )}
    </Panel>
  );
}
