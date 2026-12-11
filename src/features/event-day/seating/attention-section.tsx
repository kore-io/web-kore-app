import { Badge, Button } from '@kore-io/design';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  SeatingAttentionResponse,
  SeatingTableResponse,
} from '../../../shared/api/generated/model';
import { lockedProps, useWriteLock } from '../../billing/lifecycle/blocked';
import { guestDisplayName } from './seating-helpers';

/**
 * Lista "Precisa de atenção" no topo do Mapa de mesas (MM RN07; Pena 6 e 7; decisão 410(3)):
 * só aparece quando há itens. Mostra quem recusou, foi para a lixeira ou voltou dela.
 */
export function AttentionSection({
  items,
  tableById,
  lockId,
  busyGuestId,
  onRemoveFromTable,
  onChangeTable,
  onAcknowledge,
}: {
  items: readonly SeatingAttentionResponse[];
  tableById: ReadonlyMap<string, SeatingTableResponse>;
  lockId: string;
  busyGuestId: string | null;
  onRemoveFromTable: (item: SeatingAttentionResponse) => void;
  onChangeTable: (item: SeatingAttentionResponse) => void;
  onAcknowledge: (item: SeatingAttentionResponse) => void;
}) {
  const { t } = useTranslation('eventDay');
  const headingId = useId();
  const lock = useWriteLock();

  if (items.length === 0) return null;

  return (
    <section className="kore-seating__attention" aria-labelledby={headingId}>
      <div className="kore-seating__attention-header">
        <h2 id={headingId} className="kore-seating__attention-title">
          {t('seating.attention.title')}
        </h2>
        <p className="kore-seating__attention-description">{t('seating.attention.description')}</p>
      </div>
      <ul className="kore-seating__attention-list">
        {items.map((item) => {
          const name = guestDisplayName({ name: item.name, t });
          const tableName = tableById.get(item.tableId)?.name ?? '';
          const busy = busyGuestId === item.guestId;
          const locked = lockedProps({ locked: lock.locked, id: lockId });
          return (
            <li key={`${item.guestId}-${item.reason}`} className="kore-seating__attention-row">
              <div className="kore-seating__attention-info">
                <span className="kore-seating__attention-name">
                  {t('seating.attention.item', { name, table: tableName })}
                </span>
                <Badge tone={item.reason === 'restored' ? 'warning' : 'danger'}>
                  {t(`seating.attention.reason.${item.reason}`)}
                </Badge>
              </div>
              <div className="kore-seating__attention-actions">
                {item.reason === 'restored' && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="kore-seating__attention-btn"
                    aria-label={t('seating.attention.changeTableAria', { name })}
                    disabled={busy}
                    onClick={() => onChangeTable(item)}
                    {...locked}
                  >
                    {t('seating.attention.changeTable')}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="kore-seating__attention-btn"
                  aria-label={t('seating.attention.removeFromTableAria', { name })}
                  disabled={busy}
                  onClick={() => onRemoveFromTable(item)}
                  {...locked}
                >
                  {t('seating.attention.removeFromTable')}
                </Button>
                {item.reason === 'restored' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="kore-seating__attention-btn"
                    aria-label={t('seating.attention.okAria', { name })}
                    disabled={busy}
                    onClick={() => onAcknowledge(item)}
                    {...locked}
                  >
                    {t('seating.attention.ok')}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
