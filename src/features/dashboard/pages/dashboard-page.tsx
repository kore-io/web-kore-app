import { Alert, Badge, Button, EmptyState, PageHeader, StatCard } from '@kore-io/design';
import { Check, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type {
  ActivityResponse,
  ChecklistItemResponse,
  DashboardResponse,
  MeMembershipResponse,
} from '../../../shared/api/generated/model';
import { useDashboardControllerGetV1 } from '../../../shared/api/generated/rsvp/rsvp';
import { dayMonthIn, oneDot } from '../../../shared/date-texts';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { deliveryBadges } from '../../guests/components/delivery-badges';
import { useActiveWedding, type Audience } from '../../guests/hooks/use-active-wedding';
import type { sentFilters } from '../../guests/hooks/use-party-filters';
import { useMarkNotificationRead } from '../../notifications/hooks/use-mark-notification-read';
import { isResponseItem } from '../../notifications/notification-shape';
import { siteStatus } from '../../site/site-texts';
import {
  activityDate,
  activityTexts,
  buffetDetail,
  countdownLine,
  guestsDetail,
  longDate,
  rateDetail,
} from '../dashboard-texts';
import { GiftsCard } from './gifts-card';
import { ThankYouCard } from './thank-you-card';
import { guestsByRespondedAt } from '../../guests/hooks/use-party-filters';
import { useArea, useAreaPaths, type AreaPaths } from '../../../app/area';
import { formatRsvpPercent } from '../../../shared/rsvp-percent';
import { canOpenPublish, publishWaitsCouple } from '../../billing/publish/publish-entry';
import { lifecycleView } from '../../billing/lifecycle/lifecycle';
import { deliveriesClosed, expiredClosedText } from '../../deliveries/delivery-closed';
import { useWriteLock } from '../../billing/lifecycle/blocked';
import {
  LifecycleBadge,
  lifecycleAction,
  lifecycleActionLabel,
  lifecycleText,
} from '../../billing/lifecycle/lifecycle-banner';
import { useMembership } from '../../guests/hooks/use-membership';

/** O motivo do que está fechado, no topo: os botões travados apontam para ele (434(4)). */
const CLOSED_REASON_ID = 'kore-dashboard-closed';

/** O caminho de cada item do Checklist (RN03), na área da tela. */
function checklistPaths(area: AreaPaths): Record<ChecklistItemResponse['key'], string> {
  return {
    guests: area.guests,
    appearance: area.siteSection({ section: 'aparencia' }),
    pixKey: area.giftsPixKey,
    publish: area.billingPublish,
    invites: area.deliveryInvites,
    reminders: area.deliveryReminder,
  };
}

/** O status de envio e o valor do filtro de Envios na URL (RN02). */
const DELIVERY_ROWS = [
  { key: 'notSent', label: 'not_sent', slug: 'nao-enviado' },
  { key: 'sent', label: 'sent', slug: 'enviado' },
  { key: 'viewed', label: 'viewed', slug: 'visualizado' },
  { key: 'responded', label: 'responded', slug: 'respondido' },
] as const satisfies readonly {
  key: keyof DashboardResponse['delivery'];
  label: string;
  slug: keyof typeof sentFilters;
}[];

/**
 * Dashboard do casal (/app; Dashboard RN01 a RN08): a saudação com a contagem, as ações
 * rápidas e os cartões da F5 (Convidados, Buffet, Taxa de resposta, Envios, Status do site,
 * Checklist e Atividade recente). Os números vêm do servidor na hora, e a tela relê ao
 * voltar à aba.
 */
export function DashboardPage() {
  const { weddingId, audience } = useActiveWedding();
  if (!weddingId) return null;
  return <Dashboard weddingId={weddingId} audience={audience} />;
}

function Dashboard({ weddingId, audience }: { weddingId: string; audience: Audience }) {
  const area = useAreaPaths();
  const { kind, support } = useArea();
  const { t } = useTranslation('dashboard');
  const { t: tDeliveries } = useTranslation('deliveries');
  const navigate = useNavigate();
  const { data: me } = useMeControllerMeV1();
  const membership = useMembership({ weddingId });
  const dashboard = useDashboardControllerGetV1(weddingId, {
    query: { refetchOnWindowFocus: true },
  });
  const firstName = me?.user.name?.trim().split(/\s+/)[0];
  const now = new Date();
  const data = dashboard.data;
  // Envios RN01 e Data de saída RN07: a carência segue o pós-evento (332), como antes.
  const closedKind = data
    ? deliveriesClosed({
        status: data.site.status,
        membership,
        now,
      })
    : null;
  // O cartão Envios segue com os links no pós-evento e na carência (Envios só leitura).
  const closed = data ? closedKind !== null && closedKind !== 'post_event' : true;
  // O Enviar convites fecha também no pós-evento e na carência, com o texto dos Envios
  // (Dashboard RN05; Data de saída RN07; decisão 338, como a 331(3) no expirado).
  // O bloqueio fecha a escrita e vem à frente dos outros motivos (Bloqueado RN04).
  const lock = useWriteLock();
  const sendClosed = data ? lock.locked || closedKind !== null : true;
  const closedText =
    lock.reason ??
    expiredClosedText({ closed: closedKind, audience, t: tDeliveries }) ??
    (closedKind === 'post_event'
      ? tDeliveries('closed.postEvent')
      : t(`actions.closed.${audience}`));

  // Cadastrar a chave é só do casal. Com a escrita travada, o motivo é o da trava, que já
  // aparece uma vez, no do Enviar convites; no Ver como o casal, ele vem à frente também
  // para quem a área trata como colaboradora (403(6)).
  const pixKey = data?.gifts.keyState === 'none' ? data : null;
  const pixKeyReason =
    pixKey?.role === 'collaborator' && lock.kind !== 'support' ? t('gifts.onlyCouple') : null;
  const pixKeyDisabled = pixKeyReason !== null || lock.locked;

  const header = (
    <PageHeader
      // No Ver como o casal, o nome seria o do staff (decisão 403(3)).
      title={firstName && !support ? t('header.greeting', { name: firstName }) : t('title')}
      description={
        data
          ? (countdownLine({
              t,
              daysUntilEvent: data.daysUntilEvent,
              eventDate: data.eventDate,
              now,
            }) ?? undefined)
          : undefined
      }
      actions={
        <div className="kore-dashboard__actions">
          {/* No Ver como o casal, o Editar site é ação de edição (Voz, página 09). */}
          <Button
            variant="secondary"
            disabled={lock.kind === 'support'}
            {...(lock.kind === 'support' && data && { 'aria-describedby': CLOSED_REASON_ID })}
            onClick={() => void navigate(area.site)}
          >
            {t('actions.editSite')}
          </Button>
          {/* Dashboard RN05 e decisão 396(7): some com a chave ativa ou um pedido pendente. */}
          {pixKey && (
            <Button
              variant="secondary"
              disabled={pixKeyDisabled}
              {...(pixKeyDisabled && {
                'aria-describedby': pixKeyReason ? 'kore-dashboard-pix-key' : CLOSED_REASON_ID,
              })}
              onClick={() => void navigate(area.giftsPixKey)}
            >
              {t('gifts.registerKey')}
            </Button>
          )}
          <Button
            disabled={!data || sendClosed}
            {...(data && sendClosed && { 'aria-describedby': CLOSED_REASON_ID })}
            onClick={() => void navigate(area.deliveryInvites)}
          >
            {t('actions.sendInvites')}
          </Button>
          {pixKeyReason && (
            <p id="kore-dashboard-pix-key" className="kore-dashboard__help">
              {pixKeyReason}
            </p>
          )}
          {data && sendClosed && (
            <p id={CLOSED_REASON_ID} className="kore-dashboard__help">
              {closedText}
            </p>
          )}
        </div>
      }
    />
  );

  if (dashboard.isError) {
    return (
      <div className="kore-dashboard">
        {header}
        <LoadErrorNotice onRetry={() => void dashboard.refetch()} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="kore-dashboard">
        {header}
        <div className="kore-dashboard__grid" aria-busy="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="kore-dashboard__skeleton" />
          ))}
        </div>
      </div>
    );
  }

  const empty = data.stats.partiesTotal === 0;
  return (
    <div className="kore-dashboard">
      {header}
      {/* Na área da colaboradora, a faixa da moldura já diz isso em toda tela (D5a). */}
      {data.role === 'collaborator' && kind !== 'planner' && (
        <Alert tone="info">{t('header.collaborator')}</Alert>
      )}
      {/* O e-mail de contato do site mudou com a troca de outra pessoa do casal (Conta RN05):
          sem role="alert", some quando vence o Cancelar de quem trocou. */}
      {data.contactEmailChange && (
        <Alert tone="info" title={t('contactEmailChange.title')}>
          <p className="kore-dashboard__notice-text">
            {t(`contactEmailChange.text.${audience === 'planner' ? 'planner' : 'couple'}`, {
              email: data.contactEmailChange.email,
              date: dayMonthIn({ at: data.contactEmailChange.until, timezone: null, now }),
            })}
          </p>
          <Button variant="secondary" asChild>
            <Link to={area.siteSection({ section: 'dados-basicos' })}>
              {t('contactEmailChange.action')}
            </Link>
          </Button>
        </Alert>
      )}
      <div className="kore-dashboard__grid">
        {data.site.status === 'post_event' && (
          <ThankYouCard weddingId={weddingId} audience={audience} lockReasonId={CLOSED_REASON_ID} />
        )}
        {empty ? (
          <EmptyState
            className="kore-dashboard__empty"
            icon={<Users />}
            title={t(`guests.empty.${audience}`)}
            titleAs="h2"
            action={
              <div className="kore-dashboard__empty-action">
                <Button
                  disabled={lock.locked}
                  {...(lock.locked && { 'aria-describedby': 'kore-dashboard-empty-locked' })}
                  onClick={() => void navigate(area.guestNew)}
                >
                  {t('guests.add')}
                </Button>
                {lock.reason && (
                  <p id="kore-dashboard-empty-locked" className="kore-dashboard__empty-help">
                    {lock.reason}
                  </p>
                )}
              </div>
            }
          />
        ) : (
          <>
            <Link to={area.guests} className="kore-dashboard__card-link kore-dashboard__stat">
              <StatCard
                label={t('guests.title')}
                value={data.stats.guestsTotal}
                detail={guestsDetail({ t, stats: data.stats })}
              />
            </Link>
            <Link
              to={`${area.guests}?resposta=confirmados`}
              className="kore-dashboard__card-link kore-dashboard__stat"
            >
              <StatCard
                label={t('buffet.title')}
                value={data.stats.confirmed}
                detail={buffetDetail({ t, stats: data.stats })}
              />
            </Link>
            <Link
              to={area.deliveryDeadline}
              className="kore-dashboard__card-link kore-dashboard__stat"
            >
              <StatCard
                label={t('rate.title')}
                value={formatRsvpPercent({ percent: data.stats.rsvpPercent })}
                detail={oneDot(
                  rateDetail({ t, stats: data.stats, deadline: data.rsvpDeadline, now }),
                )}
              />
            </Link>
            <DeliveryCard
              data={data}
              closed={closed}
              beforePublish={closedKind === 'not_published'}
            />
          </>
        )}
        <SiteCard data={data} now={now} audience={audience} membership={membership} />
        <GiftsCard
          gifts={data.gifts}
          audience={audience}
          collaborator={data.role === 'collaborator'}
          lockReasonId={CLOSED_REASON_ID}
        />
        <ChecklistCard items={data.checklist} publishWaits={publishWaitsCouple(data.site.status)} />
        {!empty && <ActivityCard weddingId={weddingId} items={data.recentActivity} now={now} />}
      </div>
    </div>
  );
}

/** Envios (RN02): os grupos por status; cada um abre Enviar convites com o filtro. */
function DeliveryCard({
  data,
  closed,
  beforePublish,
}: {
  data: DashboardResponse;
  closed: boolean;
  /** A legenda "Os envios começam depois de publicar o site." só antes de publicar (331(3)). */
  beforePublish: boolean;
}) {
  const area = useAreaPaths();
  const { t } = useTranslation('dashboard');
  return (
    <section
      className="kore-dashboard__card kore-dashboard__card--half"
      aria-labelledby="kore-dashboard-delivery"
    >
      <h2 id="kore-dashboard-delivery" className="kore-dashboard__card-title">
        {t('delivery.title')}
      </h2>
      <ul className="kore-dashboard__delivery">
        {DELIVERY_ROWS.map((row) => {
          const badge = deliveryBadges[row.label];
          const content = (
            <>
              <Badge tone={badge.tone} icon={badge.icon}>
                {t(`delivery.${row.label}`)}
              </Badge>
              <span className="kore-dashboard__delivery-value">
                {t('delivery.parties', { count: data.delivery[row.key] })}
              </span>
            </>
          );
          return (
            <li key={row.key}>
              {/* Antes de publicar, os números ficam, sem levar aos envios (RN01). */}
              {closed ? (
                <span className="kore-dashboard__delivery-row">{content}</span>
              ) : (
                <Link
                  to={`${area.deliveryInvites}?envio=${row.slug}`}
                  className="kore-dashboard__delivery-row"
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {beforePublish && <p className="kore-dashboard__card-caption">{t('delivery.closed')}</p>}
    </section>
  );
}

/** Status do site (RN02, RN07): o selo, o endereço e "No ar até {data}.", e o botão. */
function SiteCard({
  data,
  now,
  audience,
  membership,
}: {
  data: DashboardResponse;
  now: Date;
  audience: Audience;
  membership: MeMembershipResponse | undefined;
}) {
  const { t: tBilling } = useTranslation('billing');
  const area = useAreaPaths();
  const { t } = useTranslation('dashboard');
  const { t: tSite } = useTranslation('site');
  const lock = useWriteLock();
  const navigate = useNavigate();
  const status = siteStatus(data.site.status);
  const live = status === 'published' || status === 'post_event';
  const beforePublish = canOpenPublish(data.site.status);
  // A carência e o expirado (Data de saída RN06; Penpot 03, A5): o selo e o texto das faixas,
  // pelo lifecycle do /me (329(3)); sem os botões de mudar a data até o E10 (329(1)).
  const source = membership?.lifecycle && {
    lifecycle: membership.lifecycle,
    eventDate: membership.eventDate,
    timezone: membership.timezone,
  };
  // Com o bloqueio ou a exclusão agendada, a faixa substitui o texto e a ação do ciclo de vida
  // (Bloqueado RN04; 329(4); Retenção RN05; 316(8)).
  const view =
    source && !source.lifecycle.blocked && !source.lifecycle.deletionScheduledFor
      ? lifecycleView({ ...source, now })
      : null;
  const lifecycleCaption = view ? lifecycleText({ view, audience, now, t: tBilling }) : null;
  const action = view ? lifecycleAction({ view, audience }) : null;
  return (
    <section
      className="kore-dashboard__card kore-dashboard__card--half kore-dashboard__site"
      aria-labelledby="kore-dashboard-site"
    >
      <h2 id="kore-dashboard-site" className="kore-dashboard__card-title">
        {t('site.title')}
      </h2>
      {source ? (
        <LifecycleBadge source={source} expiredTone="danger" className="kore-dashboard__badge" />
      ) : (
        status && (
          <Badge
            tone={live ? 'success' : 'neutral'}
            {...(live && { icon: <Check strokeWidth={2.4} /> })}
            className="kore-dashboard__badge"
          >
            {tSite(`status.${status}`)}
          </Badge>
        )
      )}
      {data.site.slug && (
        <p className="kore-dashboard__site-address">{tSite('address', { slug: data.site.slug })}</p>
      )}
      {lifecycleCaption && <p className="kore-dashboard__card-caption">{lifecycleCaption}</p>}
      {/* Com a exclusão agendada o site está fora do ar (Retenção RN05): sem o "No ar até". */}
      {!lifecycleCaption &&
        live &&
        data.site.endDate &&
        !source?.lifecycle.deletionScheduledFor && (
          <p className="kore-dashboard__card-caption">
            {oneDot(t('site.endDate', { date: longDate({ day: data.site.endDate, now }) }))}
          </p>
        )}
      {status === 'awaiting_couple' && (
        <p id="kore-dashboard-site-waits" className="kore-dashboard__card-text">
          {t('site.awaitingCouple')}
        </p>
      )}
      {/* Antes de publicar, o preço só no Publicar (Publicar e pagar RN13; Penpot 03, A5). */}
      {beforePublish && (
        <p className="kore-dashboard__card-caption">{t(`site.freeToBuild.${audience}`)}</p>
      )}
      {(beforePublish || lock.kind === 'support') && lock.reason && (
        <p id="kore-dashboard-site-locked" className="kore-dashboard__card-text">
          {lock.reason}
        </p>
      )}
      <div className="kore-dashboard__card-actions">
        {beforePublish ? (
          <Button
            size="sm"
            variant="secondary"
            // Decisão 325: o casal ainda não aceitou; o motivo é o aviso acima. Bloqueado RN04:
            // o motivo do bloqueio.
            disabled={lock.locked || publishWaitsCouple(data.site.status)}
            {...(lock.locked
              ? { 'aria-describedby': 'kore-dashboard-site-locked' }
              : publishWaitsCouple(data.site.status) && {
                  'aria-describedby': 'kore-dashboard-site-waits',
                })}
            onClick={() => void navigate(area.billingPublish)}
          >
            {t('site.publish')}
          </Button>
        ) : action ? (
          // A ação do casal (Penpot 03, A5): Adiar a data, Renovar, Voltar ao ar ou Exportar.
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void navigate(action.to === 'endDate' ? area.billingEndDate : area.guestExport)
            }
          >
            {lifecycleActionLabel({ label: action.label, t: tBilling })}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            disabled={lock.kind === 'support'}
            {...(lock.kind === 'support' && { 'aria-describedby': 'kore-dashboard-site-locked' })}
            onClick={() => void navigate(area.site)}
          >
            {t('site.edit')}
          </Button>
        )}
      </div>
    </section>
  );
}

/** Checklist (RN03): na ordem do servidor; o feito com o ícone e riscado. */
function ChecklistCard({
  items,
  publishWaits,
}: {
  items: ChecklistItemResponse[];
  publishWaits: boolean;
}) {
  const area = useAreaPaths();
  const { t } = useTranslation('dashboard');
  const next = items.find((item) => !item.done)?.key;
  const label = (item: ChecklistItemResponse) => {
    // Sem grupos, sem a contagem "(0 de 0 grupos)": só "Enviar os convites".
    if (!item.done && item.progress && item.progress.total > 0 && item.key === 'invites') {
      return t('checklist.invitesProgress', {
        done: item.progress.done,
        total: item.progress.total,
      });
    }
    if (!item.done && item.progress && item.key === 'reminders') {
      return t('checklist.remindersProgress', {
        count: item.progress.total - item.progress.done,
      });
    }
    return t(`checklist.${item.key}`);
  };
  return (
    <section
      className="kore-dashboard__card kore-dashboard__card--half"
      aria-labelledby="kore-dashboard-checklist"
    >
      <h2 id="kore-dashboard-checklist" className="kore-dashboard__card-title">
        {t('checklist.title')}
      </h2>
      <ol className="kore-dashboard__checklist">
        {items.map((item) => (
          <li
            key={item.key}
            className="kore-dashboard__check"
            data-state={item.done ? 'done' : item.key === next ? 'next' : 'todo'}
          >
            <span className="kore-dashboard__check-box" aria-hidden="true">
              {item.done && <Check strokeWidth={2.4} />}
            </span>
            {/* Decisão 325: sem o aceite do casal, o Publicar o site fica sem link, com o motivo. */}
            {item.key === 'publish' && !item.done && publishWaits ? (
              <span className="kore-dashboard__check-text">
                <span className="kore-dashboard__check-link">{label(item)}</span>
                <span className="kore-dashboard__check-reason">{t('site.awaitingCouple')}</span>
              </span>
            ) : (
              <Link to={checklistPaths(area)[item.key]} className="kore-dashboard__check-link">
                {label(item)}
                {/* O estado para o leitor de tela; na tela, a caixa marcada (decisão 239(B2)). */}
                {item.done && (
                  <>
                    {' '}
                    <span className="kore-dashboard__sr">{t('checklist.done')}</span>
                  </>
                )}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Atividade recente (RN04): as 5 últimas, com o texto da central e a data; abrir leva ao
 * Painel do grupo (1 grupo) ou à lista (vários) e marca a notificação como lida.
 */
function ActivityCard({
  weddingId,
  items: all,
  now,
}: {
  weddingId: string;
  items: ActivityResponse[];
  now: Date;
}) {
  const area = useAreaPaths();
  const { t } = useTranslation('dashboard');
  // Só as respostas: a API monta os grupos do payload da notificação, e a central do casal
  // já recebe os avisos de cobrança (outro formato), que o app desenha no front da F3.
  const items = all.filter((item) => isResponseItem(item.groups));
  const markRead = useMarkNotificationRead({ weddingId });
  return (
    <section
      className="kore-dashboard__card kore-dashboard__card--half"
      aria-labelledby="kore-dashboard-activity"
    >
      <h2 id="kore-dashboard-activity" className="kore-dashboard__card-title">
        {t('activity.title')}
      </h2>
      {items.length === 0 ? (
        <p className="kore-dashboard__card-text">{t('activity.empty')}</p>
      ) : (
        <ul className="kore-dashboard__activity">
          {items.map((item) => {
            const texts = activityTexts({ t, item });
            const [first] = item.groups;
            const to =
              item.count <= 1 && first
                ? area.guestParty({ partyId: first.partyId })
                : guestsByRespondedAt(area.guests);
            return (
              <li key={item.id}>
                <Link
                  to={to}
                  className="kore-dashboard__activity-item"
                  onClick={() => {
                    // Abrir marca como lida (Central RN05); a da colaboradora não tem o que marcar.
                    if (item.source === 'notification' && item.readAt === null) {
                      markRead({ id: item.id });
                    }
                  }}
                >
                  <span className="kore-dashboard__activity-title">{texts.title}</span>
                  <span className="kore-dashboard__activity-date">
                    {activityDate({ t, at: item.at, now })}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
