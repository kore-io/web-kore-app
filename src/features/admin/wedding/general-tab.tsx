import { shownName } from '../../../shared/deleted-account';
import { Alert, Button } from '@kore-io/design';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type {
  AdminEventStaffResponse,
  AdminPendingPaymentResponse,
  AdminWeddingGeneralResponse,
} from '../../../shared/api/generated/model';
import { Panel } from '../../../shared/components/panel';
import { ValueList, ValueRow } from '../../../shared/components/value-list';
import { dayAndTimeIn, numericDate } from '../../../shared/date-texts';
import { formatCents } from '../../../shared/money';
import { deletionHoldShortText } from '../../billing/lifecycle/deletion-hold';
import { CouplePanel } from './couple-panel';
import { PixKeyPanel } from './pix-key-panel';
import { ReassignDialog } from './reassign-dialog';
import { BRASILIA, fullDay, hourOf, NO_DATA, shortDay } from './wedding-texts';

/**
 * A aba Geral do detalhe (Backoffice - acesso RN06; Voz, página 07; decisões 316(11)(f), 320
 * e 395): o bloqueio e o pagamento pendente, o casal, as datas, o indicador e as pessoas com
 * acesso, com a chave Pix do casal embaixo, na largura toda.
 */
export function GeneralTab({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  return (
    <div className="kore-admin-wedding__general">
      <BlockNotice wedding={wedding} />
      {wedding.pendingPayment && <PendingNotice payment={wedding.pendingPayment} />}
      <div className="kore-admin-wedding__blocks">
        <CouplePanel wedding={wedding} />
        <Dates wedding={wedding} />
        <Referrer wedding={wedding} />
        <People wedding={wedding} />
      </div>
      <EventStaffPanel wedding={wedding} />
      <PixKeyPanel wedding={wedding} />
    </div>
  );
}

function BlockNotice({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const { block, status } = wedding;
  if (!block) return null;
  const when = { date: fullDay(block.blockedAt), time: hourOf(block.blockedAt) };
  return (
    <Alert
      tone="danger"
      title={
        block.blockedByName
          ? t('wedding.blocked.by', { ...when, name: block.blockedByName })
          : t('wedding.blocked.alone', when)
      }
    >
      {block.reason && <p>{t('wedding.blocked.reason', { reason: block.reason })}</p>}
      {status !== 'purged' && (
        <p>{t('wedding.blocked.before', { status: t(`weddings.status.${status}`) })}</p>
      )}
    </Alert>
  );
}

/** O pagamento pendente: a API só o manda ao Admin (RN02). */
function PendingNotice({ payment }: { payment: AdminPendingPaymentResponse }) {
  const { t } = useTranslation('admin');
  return (
    <Alert tone="warning">
      {t(`wedding.pending.${payment.method}`, {
        amount: formatCents({ cents: payment.amountCents }),
        date: shortDay({ at: payment.createdAt, now: new Date() }),
      })}
    </Alert>
  );
}

function Dates({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const { t: tBilling } = useTranslation('billing');
  // A trava da exclusão da conta vem no lugar da data de exclusão que já passou (Conta RN11).
  const hold = wedding.deletionHold;
  const day = (value: string | null | undefined) => (value ? numericDate(value) : NO_DATA);
  return (
    <Panel title={t('wedding.dates.title')}>
      <ValueList className="kore-admin-wedding__dates">
        <ValueRow
          label={t('wedding.dates.published')}
          value={wedding.publishedAt ? fullDay(wedding.publishedAt) : NO_DATA}
        />
        <ValueRow label={t('wedding.dates.endDate')} value={day(wedding.endDate)} />
        <ValueRow label={t('wedding.dates.graceUntil')} value={day(wedding.graceUntil)} />
        <ValueRow
          label={t('wedding.dates.purgeAt')}
          value={
            hold
              ? deletionHoldShortText({ hold, t: tBilling, now: new Date() })
              : day(wedding.purgeAt)
          }
        />
      </ValueList>
    </Panel>
  );
}

function Referrer({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const { referrer, referralSource } = wedding;
  const origin = ORIGINS.find((item) => item === referralSource);
  const { reassignment } = wedding;
  return (
    <Panel title={t('wedding.referrer.title')}>
      <p className="kore-admin-wedding__text">
        {!referrer
          ? t('wedding.referrer.none')
          : origin
            ? t('wedding.referrer.value', {
                name: shownName(referrer),
                origin: t(`wedding.referrer.origin.${origin}`),
              })
            : shownName(referrer)}
      </p>
      {/* A API só manda a reatribuição ao Admin. */}
      {reassignment && (
        <p className="kore-admin-wedding__meta">
          {t('wedding.reassign.history', {
            date: fullDay(reassignment.at),
            name:
              shownName({
                name: reassignment.previousName,
                accountDeleted: reassignment.previousNameAccountDeleted,
              }) ?? t('wedding.reassign.none'),
          })}
        </p>
      )}
      <Reassign wedding={wedding} />
    </Panel>
  );
}

/**
 * O Reatribuir indicador, que só o Admin vê (RN07; decisão 316(11)(a)): desabilitado, com o
 * motivo, depois da publicação paga ou com um pagamento aguardando confirmação (395(4)).
 */
function Reassign({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const me = useMeControllerMeV1();
  const button = useRef<HTMLButtonElement>(null);
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  if (me.data?.user.platformRole !== 'admin') return null;
  const reason = wedding.publicationPaidAt
    ? t('wedding.reassign.paid', {
        date: shortDay({ at: wedding.publicationPaidAt, now: new Date() }),
      })
    : wedding.pendingPayment
      ? t('wedding.reassign.pending')
      : null;
  return (
    <div className="kore-admin-wedding__action">
      <Button
        ref={button}
        variant="secondary"
        disabled={reason !== null}
        {...(reason !== null && { 'aria-describedby': reasonId })}
        onClick={() => setOpen(true)}
      >
        {t('wedding.reassign.button')}
      </Button>
      {reason !== null && (
        <p id={reasonId} className="kore-admin-wedding__meta">
          {reason}
        </p>
      )}
      {open && (
        <ReassignDialog
          weddingId={wedding.id}
          coupleNames={wedding.coupleNames ?? NO_DATA}
          currentId={wedding.referrer?.id ?? null}
          returnFocusRef={button}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** Como o indicador chegou (decisão 395(2)). */
const ORIGINS = [
  'referral_link',
  'admin_reassigned',
  'invited_before_payment',
  'created_by_planner',
  'created_by_seller',
] as const;

function People({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const people = wedding.people ?? [];
  const now = new Date();
  return (
    <Panel title={t('wedding.people.title')}>
      {people.length === 0 ? (
        <p className="kore-admin-wedding__text">{NO_DATA}</p>
      ) : (
        <ul className="kore-admin-wedding__list">
          {people.map((person) => (
            <li key={person.userId} className="kore-admin-wedding__person">
              <span className="kore-admin-wedding__name">{person.name ?? person.email}</span>
              <span className="kore-admin-wedding__meta">
                {t('wedding.people.since', {
                  role: t(`wedding.people.role.${person.role}`),
                  date: shortDay({ at: person.since, now }),
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/**
 * Equipe do evento no Geral (EE RN15; Pena 55 e 10/12 item 13; Admin e suporte).
 * Janela sempre no fuso do casamento (`member.timezone`); removidos/vencidos não vêm da API.
 */
function EventStaffPanel({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const members = wedding.eventStaff ?? [];
  return (
    <Panel title={t('wedding.eventStaff.title')}>
      {members.length === 0 ? (
        <p className="kore-admin-wedding__text">{NO_DATA}</p>
      ) : (
        <ul className="kore-admin-wedding__list">
          {members.map((member) => (
            <li key={member.id} className="kore-admin-wedding__text">
              {formatEventStaffLine({ member, t })}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function formatEventStaffLine({
  member,
  t,
}: {
  member: AdminEventStaffResponse;
  t: ReturnType<typeof useTranslation<'admin'>>['t'];
}): string {
  const parts: string[] = [];
  if (member.situation === 'accepted') {
    if (member.name) parts.push(member.name);
    parts.push(member.emailMasked);
  } else {
    parts.push(member.emailMasked);
    parts.push(t('wedding.eventStaff.pending'));
  }

  if (member.windowStart && member.windowEnd) {
    const timezone = member.timezone || BRASILIA;
    const start = dayAndTimeIn({ at: member.windowStart, timezone });
    const end = dayAndTimeIn({ at: member.windowEnd, timezone });
    parts.push(
      t('wedding.eventStaff.window', {
        start: `${start.date} ${start.time}`,
        end: `${end.date} ${end.time}`,
      }),
    );
  }

  const invitedBy = shownName({
    name: member.invitedBy,
    accountDeleted: member.invitedByAccountDeleted,
  });
  if (invitedBy) {
    parts.push(t('wedding.eventStaff.invitedBy', { name: invitedBy }));
  }

  return parts.join(' · ');
}
