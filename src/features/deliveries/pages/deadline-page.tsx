import { Alert, Button, DateField, Spinner, StatCard, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import type { DashboardResponse } from '../../../shared/api/generated/model';
import {
  getDashboardControllerGetV1QueryKey,
  coupleResponsesControllerDeadlineV1,
  useDashboardControllerGetV1,
} from '../../../shared/api/generated/rsvp/rsvp';
import {
  getSiteControllerGetV1QueryKey,
  useSiteControllerGetV1,
} from '../../../shared/api/generated/site/site';
import { apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { oneDot, shortDayMonth } from '../../../shared/date-texts';
import { useActiveWedding, type Audience } from '../../guests/hooks/use-active-wedding';
import { deadlineState } from '../deadline';
import { useAreaPaths } from '../../../app/area';
import { useBlockedToast, useWriteLock } from '../../billing/lifecycle/blocked';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';

/** Envios › Prazo de resposta (Prazo e respostas RN01 a RN03; Penpot A7). */
export function DeadlinePage() {
  const { weddingId, audience } = useActiveWedding();
  if (!weddingId) return null;
  return <Deadline weddingId={weddingId} audience={audience} />;
}

function Deadline({ weddingId, audience }: { weddingId: string; audience: Audience }) {
  const { t } = useTranslation('deliveries');
  const dashboard = useDashboardControllerGetV1(weddingId);
  // O fuso do casamento (o Dashboard não traz): as contas do prazo são nele (RN01).
  const site = useSiteControllerGetV1(weddingId);
  // Sem o Dashboard ou sem o site (o fuso), o aviso com o Tentar de novo, e não o Spinner.
  if (dashboard.isError || site.isError) {
    return (
      <LoadErrorNotice
        onRetry={() => {
          if (dashboard.isError) void dashboard.refetch();
          if (site.isError) void site.refetch();
        }}
      />
    );
  }
  if (!dashboard.data || !site.data) {
    return (
      <div className="kore-deadline__loading">
        <Spinner label={t('deadline.label')} />
      </div>
    );
  }
  return (
    <DeadlineForm
      // Depois de gravar, o formulário volta com o prazo novo.
      key={dashboard.data.rsvpDeadline ?? ''}
      weddingId={weddingId}
      audience={audience}
      dashboard={dashboard.data}
      timezone={site.data.timezone}
    />
  );
}

function DeadlineForm({
  weddingId,
  audience,
  dashboard,
  timezone,
}: {
  weddingId: string;
  audience: Audience;
  dashboard: DashboardResponse;
  timezone: string | null;
}) {
  const area = useAreaPaths();
  const { t } = useTranslation('deliveries');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const blockedToast = useBlockedToast();
  const lock = useWriteLock();
  const queryClient = useQueryClient();
  const now = new Date();
  const saved = dashboard.rsvpDeadline;
  const [value, setValue] = useState(saved ?? '');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // Um toque, um envio (430).
  const sendLock = useRequestLock();
  // Vindo do aviso "O prazo de confirmação foi apagado" (data nova, B10), o campo vem em destaque.
  const highlight =
    (useLocation().state as { highlightDeadline?: boolean } | null)?.highlightDeadline === true;
  const fieldRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (highlight) fieldRef.current?.querySelector('input')?.focus();
  }, [highlight]);
  const state = deadlineState({ deadline: saved, timezone, now });
  const date = (day: string) => shortDayMonth({ day, now });

  async function put(rsvpDeadline: string | null) {
    setSending(true);
    try {
      await coupleResponsesControllerDeadlineV1(weddingId, { rsvpDeadline });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getDashboardControllerGetV1QueryKey(weddingId) }),
        queryClient.invalidateQueries({ queryKey: getSiteControllerGetV1QueryKey(weddingId) }),
      ]);
      showToast({
        tone: 'success',
        message: rsvpDeadline ? t('deadline.saved') : t('deadline.removed'),
      });
    } catch (caught) {
      const code = apiErrorCode({ error: caught });
      if (code === 'DEADLINE_IN_PAST') setError(t(`deadline.inPast.${audience}`));
      else if (code === 'DEADLINE_AFTER_EVENT' && dashboard.eventDate)
        setError(oneDot(t(`deadline.afterEvent.${audience}`, { date: date(dashboard.eventDate) })));
      // O bloqueio em corrida (Bloqueado RN04): o Toast com o motivo.
      else if (blockedToast(caught)) return;
      else
        showToast({
          tone: 'danger',
          message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
        });
    } finally {
      setSending(false);
    }
  }

  const hint =
    error ??
    (state.kind === 'ended'
      ? t(`deadline.reopen.${audience}`)
      : state.kind === 'none'
        ? t('deadline.none')
        : saved &&
          oneDot(
            state.kind === 'today'
              ? t('deadline.today', { date: date(saved) })
              : t('deadline.daysLeft', { count: state.daysLeft, date: date(saved) }),
          ));
  const pending = dashboard.reminderQueue;

  return (
    <form
      className="kore-deadline"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (value && value !== saved) void sendLock.hold(() => put(value));
      }}
    >
      {state.kind === 'ended' && saved && (
        <Alert tone="warning" title={oneDot(t('deadline.ended', { date: date(saved) }))}>
          {t('deadline.endedText')}
        </Alert>
      )}
      <div ref={fieldRef} className={highlight ? 'kore-deadline__field--highlight' : undefined}>
        <FormField
          label={t('deadline.label')}
          hint={hint ?? undefined}
          hintTone={error ? 'danger' : 'neutral'}
        >
          {({ id, describedBy, invalid }) => (
            <DateField
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
            />
          )}
        </FormField>
      </div>
      {state.kind !== 'ended' && (
        <Alert tone="info" title={t(`deadline.notice.${audience}`)}>
          {t('deadline.noticeText')}
        </Alert>
      )}
      <StatCard
        label={t('deadline.pendingLabel')}
        value={pending.guests}
        detail={
          <>
            {t('deadline.pendingDetail', {
              guests: t('deadline.pendingGuests', { count: pending.guests }),
              parties: t('deadline.pendingParties', { count: pending.parties }),
            })}
            {' · '}
            <Link className="kore-deadline__remind" to={area.deliveryReminder}>
              {t('deadline.remind')}
            </Link>
          </>
        }
      />
      {lock.reason && (
        <p id="kore-deadline-locked" className="kore-deadline__locked">
          {lock.reason}
        </p>
      )}
      <div className="kore-deadline__actions">
        {saved && (
          <Button
            type="button"
            variant="secondary"
            disabled={sending || lock.locked}
            {...(lock.locked && { 'aria-describedby': 'kore-deadline-locked' })}
            onClick={() => void sendLock.hold(() => put(null))}
          >
            {t('deadline.remove')}
          </Button>
        )}
        <Button
          type="submit"
          disabled={sending || lock.locked || !value || value === saved}
          {...(lock.locked && { 'aria-describedby': 'kore-deadline-locked' })}
        >
          {t('deadline.save')}
        </Button>
      </div>
    </form>
  );
}
