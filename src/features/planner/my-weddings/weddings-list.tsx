import { Badge, Button } from '@kore-io/design';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { areaPaths, plannerWeddingBase } from '../../../app/area';
import type { MyWeddingItemResponse } from '../../../shared/api/generated/model';
import { formatRsvpPercent } from '../../../shared/rsvp-percent';
import { numericDate } from '../../../shared/date-texts';
import { relativeEventDayLabel } from '../../event-day/staff/event-staff-routing';
import { coupleName, displayStatus } from './my-weddings-filters';
import { deletionHoldShortText } from '../../billing/lifecycle/deletion-hold';
import { WeddingStatusBadge } from './wedding-status-badge';

/**
 * A lista de Meus casamentos (RN02 e RN15; Penpot 03; Pena 88; decisão 410(2)): a tabela
 * Casal · Data · Status · Respostas · Origem do tablet em diante, e os cartões no celular.
 * Dentro da janela do evento (`eventDayWindow !== null`), exibe o botão secundário "Dia do
 * evento" com o selo relativo ("Hoje" / "Amanhã" / "Ontem") levando direto ao Check-in.
 */
export function WeddingsList({
  weddings,
  weddingPath,
  now = new Date(),
}: {
  weddings: readonly MyWeddingItemResponse[];
  weddingPath: (weddingId: string) => string;
  now?: Date;
}) {
  const { t } = useTranslation('planner');
  const navigate = useNavigate();
  const date = (wedding: MyWeddingItemResponse) =>
    wedding.eventDate ? numericDate(wedding.eventDate) : t('myWeddings.noDate');
  // Sem convidados, "—" (RN02).
  const responses = (wedding: MyWeddingItemResponse) =>
    wedding.guestsTotal > 0 ? formatRsvpPercent({ percent: wedding.rsvpPercent }) : '—';

  const eventDayEntry = (wedding: MyWeddingItemResponse) => {
    if (!wedding.eventDayWindow) return null;
    const couple = coupleName(wedding);
    const relative = relativeEventDayLabel({ window: wedding.eventDayWindow, now });
    const checkInPath = areaPaths(
      plannerWeddingBase({ weddingId: wedding.weddingId }),
    ).eventDayCheckIn;
    return (
      <div className="kore-my-weddings__event-day">
        <Button
          type="button"
          variant="secondary"
          className="kore-my-weddings__event-day-btn"
          aria-label={t('myWeddings.eventDay.ariaLabel', { couple })}
          onClick={(event) => {
            event.stopPropagation();
            void navigate(checkInPath);
          }}
        >
          {t('myWeddings.eventDay.button')}
        </Button>
        <Badge tone="highlight">{t(`myWeddings.eventDay.${relative}`)}</Badge>
      </div>
    );
  };

  return (
    <>
      <table className="kore-my-weddings__table">
        <thead>
          <tr>
            <th scope="col">{t('myWeddings.columns.couple')}</th>
            <th scope="col">{t('myWeddings.columns.date')}</th>
            <th scope="col">{t('myWeddings.columns.status')}</th>
            <th scope="col">{t('myWeddings.columns.responses')}</th>
            <th scope="col">{t('myWeddings.columns.origin')}</th>
            <td aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {weddings.map((wedding) => {
            const eventDay = eventDayEntry(wedding);
            return (
              <tr
                key={wedding.weddingId}
                className="kore-my-weddings__row"
                onClick={() => void navigate(weddingPath(wedding.weddingId))}
              >
                <th scope="row">
                  <div className="kore-my-weddings__couple-cell">
                    <Link
                      className="kore-my-weddings__couple"
                      to={weddingPath(wedding.weddingId)}
                      // O clique na linha já navega; o do link não repete.
                      onClick={(event) => event.stopPropagation()}
                    >
                      {coupleName(wedding)}
                    </Link>
                    {eventDay}
                    <DeletionHoldLine hold={wedding.deletionHold} />
                  </div>
                </th>
                <td>{date(wedding)}</td>
                <td>
                  <WeddingStatusBadge status={displayStatus(wedding)} />
                </td>
                <td>{responses(wedding)}</td>
                <td>{t(`myWeddings.origin.${wedding.origin}`)}</td>
                <td className="kore-my-weddings__chevron-cell">
                  <ChevronRight aria-hidden="true" className="kore-my-weddings__chevron" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="kore-my-weddings__cards">
        {weddings.map((wedding) => {
          const eventDay = eventDayEntry(wedding);
          const cardBody = (
            <>
              <span className="kore-my-weddings__card-body">
                <span className="kore-my-weddings__card-couple">{coupleName(wedding)}</span>
                <span className="kore-my-weddings__card-meta">
                  {date(wedding)} · {wedding.city} ({wedding.state})
                </span>
                <DeletionHoldLine hold={wedding.deletionHold} />
                <span className="kore-my-weddings__card-status">
                  <WeddingStatusBadge status={displayStatus(wedding)} />
                  {wedding.guestsTotal > 0 && (
                    <span>
                      {t('myWeddings.responses', {
                        percent: formatRsvpPercent({ percent: wedding.rsvpPercent }),
                      })}
                    </span>
                  )}
                </span>
                <span className="kore-my-weddings__card-origin">
                  {t(`myWeddings.origin.${wedding.origin}`)}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="kore-my-weddings__chevron" />
            </>
          );
          if (!eventDay) {
            return (
              <li key={wedding.weddingId}>
                <Link className="kore-my-weddings__card" to={weddingPath(wedding.weddingId)}>
                  {cardBody}
                </Link>
              </li>
            );
          }
          return (
            <li
              key={wedding.weddingId}
              className="kore-my-weddings__card kore-my-weddings__card--event-day"
            >
              <Link className="kore-my-weddings__card-link" to={weddingPath(wedding.weddingId)}>
                {cardBody}
              </Link>
              {eventDay}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * Por que o casamento ainda não saiu (Conta RN11; Pena E4): a linha curta, sem ponto, de quem
 * espera uma trava da exclusão da conta. Sem trava, nada.
 */
function DeletionHoldLine({ hold }: { hold: MyWeddingItemResponse['deletionHold'] }) {
  const { t } = useTranslation('billing');
  if (!hold) return null;
  return <span className="kore-my-weddings__hold">{deletionHoldShortText({ hold, t })}</span>;
}
