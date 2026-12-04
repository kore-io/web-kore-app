import { Button } from '@kore-io/design';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import type { DashboardGiftsResponse } from '../../../shared/api/generated/model';
import { useWriteLock } from '../../billing/lifecycle/blocked';
import type { Audience } from '../../guests/hooks/use-active-wedding';

/**
 * O cartão Presentes (Presentes informados RN12; Dashboard RN02; decisões 379 e 380): os
 * presentes na lista e os informados ativos, sem total em R$, ou o que falta (a chave Pix, a
 * confirmação dela ou o primeiro presente). Só com números, o cartão inteiro leva a
 * Presentes; com um botão, leva o título.
 */
export function GiftsCard({
  gifts,
  audience,
  collaborator,
}: {
  gifts: DashboardGiftsResponse;
  audience: Audience;
  collaborator: boolean;
}) {
  const { t } = useTranslation('dashboard');
  const area = useAreaPaths();
  const navigate = useNavigate();
  const lock = useWriteLock();
  const titleId = useId();
  const reasonId = useId();
  const state =
    gifts.keyState === 'none'
      ? 'noKey'
      : gifts.keyState === 'awaiting_confirmation'
        ? 'awaiting'
        : gifts.listed === 0 && gifts.declared === 0
          ? 'empty'
          : 'counts';

  const card = (title: ReactNode, children: ReactNode, className = '') => (
    <section className={`kore-dashboard__card ${className}`} aria-labelledby={titleId}>
      <h2 id={titleId} className="kore-dashboard__card-title">
        {title}
      </h2>
      {children}
    </section>
  );

  if (state === 'counts') {
    return (
      <Link to={area.gifts} className="kore-dashboard__card-link kore-dashboard__card--half">
        {card(
          t('gifts.title'),
          <>
            <p className="kore-dashboard__card-text">
              {t('gifts.listed', { count: gifts.listed })}
            </p>
            <p className="kore-dashboard__card-text">
              {gifts.declared === 0
                ? t('gifts.noneDeclared')
                : t('gifts.declared', { count: gifts.declared })}
            </p>
          </>,
        )}
      </Link>
    );
  }

  // Cadastrar a chave é só do casal; ela e o primeiro presente são escritas (a trava).
  const onlyCouple = state === 'noKey' && collaborator;
  const reason = state === 'awaiting' ? null : onlyCouple ? t('gifts.onlyCouple') : lock.reason;
  const action =
    state === 'noKey'
      ? { label: t('gifts.registerKey'), to: area.giftsPixKey }
      : state === 'empty'
        ? { label: t('gifts.add'), to: area.giftsNew }
        : audience === 'couple'
          ? { label: t('gifts.seeKey'), to: area.giftsPixKey }
          : null;
  return card(
    <Link to={area.gifts} className="kore-dashboard__title-link">
      {t('gifts.title')}
    </Link>,
    <>
      <p className="kore-dashboard__card-text">{t(`gifts.${state}.${audience}`)}</p>
      {reason && (
        <p id={reasonId} className="kore-dashboard__card-caption">
          {reason}
        </p>
      )}
      {action && (
        <div className="kore-dashboard__card-actions">
          <Button
            size="sm"
            variant="secondary"
            disabled={reason !== null}
            {...(reason && { 'aria-describedby': reasonId })}
            onClick={() => void navigate(action.to)}
          >
            {action.label}
          </Button>
        </div>
      )}
    </>,
    'kore-dashboard__card--half',
  );
}
