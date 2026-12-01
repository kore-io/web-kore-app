import { ActionMenu, Button } from '@kore-io/design';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { GiftResponse } from '../../../shared/api/generated/model';
import { lockedProps, useWriteLock } from '../../billing/lifecycle/blocked';
import { DefaultGiftImage } from './default-gift-image';
import { giftValueText } from './gift-draft';

/** O motivo da trava de escrita, uma vez por página, que os botões desabilitados citam. */
export const GIFTS_LOCK_ID = 'kore-gifts-locked';

export type GiftAction = 'edit' | 'up' | 'down' | 'close' | 'reopen';

/**
 * O cartão de um presente da Lista (G2 RN01, RN02, RN05 e RN06): imagem (ou a padrão, só
 * decorativa), título, descrição em até 3 linhas, o valor do item ou as sugestões da cota e
 * o ⋮ "Ações de {título}". O encerrado leva o Reabrir à vista.
 */
export function GiftCard({
  gift,
  onAction,
}: {
  gift: GiftResponse;
  onAction: (input: {
    action: GiftAction;
    gift: GiftResponse;
    trigger: HTMLElement | null;
  }) => void;
}) {
  const { t } = useTranslation('gifts');
  const lock = useWriteLock();
  const wrapper = useRef<HTMLSpanElement>(null);
  const closed = gift.closedAt !== null;

  function select(action: GiftAction) {
    onAction({ action, gift, trigger: wrapper.current?.querySelector('button') ?? null });
  }
  const write = lock.reason ? { disabled: true, disabledReason: lock.reason } : {};

  return (
    <li className="kore-gift-card" data-closed={closed || undefined}>
      <div className="kore-gift-card__media">
        {gift.image ? (
          <img
            className="kore-gift-card__image"
            src={gift.image.thumbUrl}
            alt={t('list.imageAlt', { title: gift.title })}
            loading="lazy"
          />
        ) : (
          <DefaultGiftImage className="kore-gift-card__image kore-gift-card__image--default" />
        )}
      </div>
      <div className="kore-gift-card__body">
        <div className="kore-gift-card__head">
          <h2 className="kore-gift-card__title">{gift.title}</h2>
          <span ref={wrapper}>
            <ActionMenu
              label={t('list.menuLabel', { title: gift.title })}
              groups={[
                [
                  {
                    id: 'edit',
                    label: t('list.actions.edit'),
                    ...write,
                    onSelect: () => select('edit'),
                  },
                  ...(closed
                    ? []
                    : [
                        {
                          id: 'up',
                          label: t('list.actions.up'),
                          ...write,
                          onSelect: () => select('up'),
                        },
                        {
                          id: 'down',
                          label: t('list.actions.down'),
                          ...write,
                          onSelect: () => select('down'),
                        },
                        {
                          id: 'close',
                          label: t('list.actions.close'),
                          ...write,
                          onSelect: () => select('close'),
                        },
                      ]),
                ],
              ]}
            />
          </span>
        </div>
        {gift.description && <p className="kore-gift-card__description">{gift.description}</p>}
        <p className="kore-gift-card__value">
          {giftValueText({ gift, other: t('list.otherAmount') })}
        </p>
        {closed && (
          <div className="kore-gift-card__footer">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => select('reopen')}
              {...lockedProps({ locked: lock.locked, id: GIFTS_LOCK_ID })}
            >
              {t('list.actions.reopen')}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
