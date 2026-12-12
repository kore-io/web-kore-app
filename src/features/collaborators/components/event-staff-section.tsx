import { shownName } from '../../../shared/deleted-account';
import { useFrozenAction, useFrozenError } from '../../account/freeze/use-account-freeze';
import { ActionReason } from '../../account/freeze/frozen-notice';
import { Alert, Avatar, Button, Dialog, Input, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getEventStaffControllerListV1QueryKey,
  useEventStaffControllerCreateV1,
  useEventStaffControllerListV1,
  useEventStaffControllerRemoveV1,
  useEventStaffControllerResendV1,
} from '../../../shared/api/generated/event-staff/event-staff';
import type { EventStaffPersonResponse } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { isValidEmail } from '../../access/email';
import {
  isWriteLocked,
  lockedProps,
  useErrorMessage,
  useWriteLock,
  WriteLockReason,
} from '../../billing/lifecycle/blocked';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import { cardDate, initials } from '../collaborators-texts';
import { formatEventWindowPoint } from '../event-staff-texts';

/**
 * Seção "Equipe do evento" dentro de Colaboradores (EE RN01–RN03, RN09–RN11, RN14;
 * Pena 32–42; decisão 460 #6 e #7). Vale igual para o casal e para a cerimonialista
 * colaboradora: ambos convidam (inclusive sem data, vencendo em 30 dias), reenviam,
 * cancelam e removem qualquer pessoa da equipe.
 */
export function EventStaffSection({
  weddingId,
  audience,
  timezone,
  now = new Date(),
}: {
  weddingId: string;
  audience: Audience;
  timezone: string | null;
  now?: Date;
}) {
  const { t } = useTranslation('collaborators');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const staff = useEventStaffControllerListV1(weddingId);
  const resend = useOneRequest(useEventStaffControllerResendV1());
  const remove = useOneRequest(useEventStaffControllerRemoveV1());

  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<EventStaffPersonResponse | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const sectionId = useId();
  const lockId = useId();
  const reasonId = useId();
  const lock = useWriteLock();
  // Convidar e reenviar congelam com a exclusão da conta; remover e cancelar seguem.
  const freeze = useFrozenAction({ lock });
  const handleFrozen = useFrozenError();
  const frozenId = useId();

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: getEventStaffControllerListV1QueryKey(weddingId) });

  function handleResend(person: EventStaffPersonResponse) {
    setBusyId(person.id);
    resend.mutate(
      { weddingId, id: person.id },
      {
        onSuccess: () => {
          void invalidate();
          showToast({
            tone: 'success',
            message: t('eventStaff.toasts.resent', { email: person.email }),
          });
        },
        onError: (error) => {
          if (handleFrozen(error)) return;
          const code = apiErrorCode({ error });
          if (code === 'RATE_LIMITED') {
            showToast({ tone: 'danger', message: t(`eventStaff.errors.dailyLimit.${audience}`) });
            return;
          }
          if (code === 'EVENT_STAFF_WINDOW_ENDED') {
            void invalidate();
            showToast({ tone: 'danger', message: t('eventStaff.errors.windowEnded') });
            return;
          }
          if (code === 'EVENT_STAFF_LIMIT_REACHED') {
            void invalidate();
            showToast({ tone: 'danger', message: t(`eventStaff.errors.limit.${audience}`) });
            return;
          }
          if (code === 'EVENT_STAFF_NOT_FOUND') {
            void invalidate();
            showToast({ tone: 'danger', message: t('couple.invite.notPending') });
            return;
          }
          showToast({
            tone: 'danger',
            message: isWriteLocked(error) ? errorMessage(error) : t('couple.invite.resendError'),
          });
        },
        onSettled: () => setBusyId(null),
      },
    );
  }

  function handleCancelPending(person: EventStaffPersonResponse) {
    setBusyId(person.id);
    remove.mutate(
      { weddingId, id: person.id },
      {
        onSuccess: () => {
          void invalidate();
          showToast({ tone: 'success', message: t('eventStaff.toasts.canceled') });
        },
        onError: (error) => {
          if (apiErrorCode({ error }) === 'EVENT_STAFF_NOT_FOUND') {
            void invalidate();
            showToast({ tone: 'danger', message: t('couple.invite.notPending') });
            return;
          }
          showToast({
            tone: 'danger',
            message: isWriteLocked(error) ? errorMessage(error) : t('couple.invite.cancelError'),
          });
        },
        onSettled: () => setBusyId(null),
      },
    );
  }

  function confirmRemove() {
    if (!removing) return;
    const displayName = removing.name ?? removing.email;
    remove.mutate(
      { weddingId, id: removing.id },
      {
        onSuccess: () => {
          setRemoving(null);
          void invalidate();
          showToast({
            tone: 'success',
            message: t('eventStaff.toasts.removed', { name: displayName }),
          });
        },
        onError: (error) => {
          setRemoving(null);
          if (apiErrorCode({ error }) === 'EVENT_STAFF_NOT_FOUND') {
            void invalidate();
          }
          showToast({ tone: 'danger', message: errorMessage(error) });
        },
      },
    );
  }

  const data = staff.data;
  const windowEnded =
    data?.window !== null &&
    data?.window !== undefined &&
    new Date(data.window.end).getTime() <= now.getTime();
  const atLimit = data !== undefined && data.count >= data.limit;
  const inviteBlockedReason = windowEnded
    ? t('eventStaff.errors.windowEnded')
    : atLimit
      ? t(`eventStaff.errors.limit.${audience}`)
      : null;

  return (
    <section
      className="kore-collaborators__card kore-collaborators__event-staff"
      aria-labelledby={sectionId}
    >
      <div className="kore-collaborators__event-staff-header">
        <h2 id={sectionId} className="kore-collaborators__title">
          {t('eventStaff.title')}
        </h2>
        <p className="kore-collaborators__help">{t('eventStaff.subtitle')}</p>
      </div>

      {staff.isError ? (
        <LoadErrorNotice onRetry={() => void staff.refetch()} />
      ) : !data ? (
        <div
          role="status"
          aria-busy="true"
          aria-label={t('eventStaff.loading')}
          className="kore-collaborators__skeleton"
        >
          <span className="kore-collaborators__skeleton-line" aria-hidden="true" />
          <span className="kore-collaborators__skeleton-line" aria-hidden="true" />
        </div>
      ) : (
        <>
          {data.data.length === 0 ? (
            <p className="kore-collaborators__empty">{t(`eventStaff.empty.${audience}`)}</p>
          ) : (
            <ul className="kore-collaborators__list">
              {data.data.map((person) => {
                const invitedBy = shownName({
                  name: person.invitedBy,
                  accountDeleted: person.invitedByAccountDeleted,
                });
                const displayName =
                  person.status === 'accepted' ? (person.name ?? person.email) : person.email;
                const statusText =
                  person.status === 'accepted'
                    ? t('eventStaff.accepted')
                    : person.status === 'expired'
                      ? t(invitedBy ? 'eventStaff.expiredBeforeSep' : 'eventStaff.expired')
                      : t('eventStaff.pending', {
                          date: person.expiresAt
                            ? cardDate({ at: person.expiresAt, timezone, now })
                            : '',
                        });
                const meta = invitedBy
                  ? t('eventStaff.metaJoin', {
                      status: statusText,
                      invitedBy: t('eventStaff.invitedBy', { name: invitedBy }),
                    })
                  : statusText;
                const isBusy = busyId === person.id;
                const locked = lockedProps({ locked: lock.locked, id: lockId });

                return (
                  <li key={person.id} className="kore-collaborators__event-staff-row">
                    <div className="kore-collaborators__member">
                      <Avatar initials={initials({ name: displayName })} />
                      <div className="kore-collaborators__who">
                        <span className="kore-collaborators__name">{displayName}</span>
                        <span className="kore-collaborators__since">{meta}</span>
                      </div>
                    </div>
                    <div className="kore-collaborators__actions">
                      {person.status === 'accepted' ? (
                        <Button
                          type="button"
                          variant="destructive"
                          className="kore-collaborators__touch-target"
                          aria-label={t('eventStaff.removeName', { name: displayName })}
                          onClick={() => setRemoving(person)}
                          {...locked}
                        >
                          {t('eventStaff.remove')}
                        </Button>
                      ) : (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            className="kore-collaborators__touch-target"
                            disabled={isBusy || windowEnded}
                            {...(!lock.locked && windowEnded && { 'aria-describedby': reasonId })}
                            onClick={() => handleResend(person)}
                            {...locked}
                            {...(freeze.frozen && freeze.props({ id: frozenId }))}
                          >
                            {t('eventStaff.resend')}
                          </Button>
                          {person.status === 'pending' && (
                            <Button
                              type="button"
                              variant="ghost"
                              className="kore-collaborators__touch-target"
                              disabled={isBusy}
                              onClick={() => handleCancelPending(person)}
                              {...locked}
                            >
                              {t('eventStaff.cancelInvitation')}
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="kore-collaborators__event-staff-cta">
            <Button
              type="button"
              variant="secondary"
              className="kore-collaborators__touch-target"
              disabled={lock.locked || inviteBlockedReason !== null}
              {...(lock.locked
                ? { 'aria-describedby': lockId }
                : inviteBlockedReason !== null && { 'aria-describedby': reasonId })}
              onClick={() => setInviteOpen(true)}
              {...(freeze.frozen && freeze.props({ id: frozenId }))}
            >
              {t('eventStaff.inviteButton')}
            </Button>
            {!lock.locked && !freeze.frozen && inviteBlockedReason && (
              <p id={reasonId} className="kore-collaborators__help">
                {inviteBlockedReason}
              </p>
            )}
            {freeze.frozen ? (
              <ActionReason action={freeze} id={frozenId} className="kore-collaborators__help" />
            ) : (
              <WriteLockReason id={lockId} className="kore-collaborators__help" />
            )}
          </div>

          <p className="kore-collaborators__help">{t('eventStaff.help')}</p>
          <p className="kore-collaborators__help">
            {data.window
              ? t('eventStaff.window', {
                  start: formatEventWindowPoint({
                    at: data.window.start,
                    timezone,
                    withAs: true,
                    now,
                  }),
                  end: formatEventWindowPoint({
                    at: data.window.end,
                    timezone,
                    withAs: true,
                    now,
                  }),
                })
              : t(`eventStaff.noDate.${audience}`)}
          </p>
        </>
      )}

      <InviteEventStaffDialog
        open={inviteOpen}
        weddingId={weddingId}
        audience={audience}
        suggestions={data?.suggestions ?? []}
        onClose={() => setInviteOpen(false)}
      />

      <Dialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        role="alertdialog"
        title={t('eventStaff.removeDialog.title', {
          name: removing?.name ?? removing?.email ?? '',
        })}
        description={t('eventStaff.removeDialog.description', {
          name: removing?.name ?? removing?.email ?? '',
        })}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={() => setRemoving(null)}>
              {t('eventStaff.removeDialog.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              aria-busy={remove.isPending || undefined}
              onClick={confirmRemove}
            >
              {t('eventStaff.removeDialog.confirm')}
            </Button>
          </>
        }
      />
    </section>
  );
}

function InviteEventStaffDialog({
  open,
  weddingId,
  audience,
  suggestions,
  onClose,
}: {
  open: boolean;
  weddingId: string;
  audience: Audience;
  suggestions: readonly string[];
  onClose: () => void;
}) {
  const { t } = useTranslation('collaborators');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const create = useOneRequest(useEventStaffControllerCreateV1());
  const handleFrozen = useFrozenError();

  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [dailyLimitNotice, setDailyLimitNotice] = useState(false);
  const formId = 'kore-invite-event-staff';

  function close() {
    setEmail('');
    setError(undefined);
    setDailyLimitNotice(false);
    onClose();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (!isValidEmail({ email: address })) {
      setError(t('eventStaff.errors.invalidEmail'));
      return;
    }
    setDailyLimitNotice(false);
    create.mutate(
      { weddingId, data: { email: address } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({
            queryKey: getEventStaffControllerListV1QueryKey(weddingId),
          });
          close();
          showToast({ tone: 'success', message: t('eventStaff.toasts.sent', { email: address }) });
        },
        onError: (failure) => {
          if (handleFrozen(failure)) {
            close();
            return;
          }
          const code = apiErrorCode({ error: failure });
          if (failure instanceof ApiError && failure.status === 400) {
            setError(t('eventStaff.errors.invalidEmail'));
            return;
          }
          if (code === 'ALREADY_MEMBER') {
            setError(t('eventStaff.errors.alreadyMember'));
            return;
          }
          if (code === 'EVENT_STAFF_ALREADY_INVITED') {
            void queryClient.invalidateQueries({
              queryKey: getEventStaffControllerListV1QueryKey(weddingId),
            });
            setError(t('eventStaff.errors.alreadyInvited'));
            return;
          }
          if (code === 'RATE_LIMITED') {
            setDailyLimitNotice(true);
            return;
          }
          if (code === 'EVENT_STAFF_LIMIT_REACHED') {
            void queryClient.invalidateQueries({
              queryKey: getEventStaffControllerListV1QueryKey(weddingId),
            });
            close();
            showToast({ tone: 'danger', message: t(`eventStaff.errors.limit.${audience}`) });
            return;
          }
          if (code === 'EVENT_STAFF_WINDOW_ENDED') {
            void queryClient.invalidateQueries({
              queryKey: getEventStaffControllerListV1QueryKey(weddingId),
            });
            close();
            showToast({ tone: 'danger', message: t('eventStaff.errors.windowEnded') });
            return;
          }
          showToast({
            tone: 'danger',
            message: isWriteLocked(failure)
              ? errorMessage(failure)
              : t('eventStaff.errors.sendError'),
          });
        },
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      role="dialog"
      title={t('eventStaff.inviteDialog.title')}
      description={t('eventStaff.inviteDialog.description')}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={close}>
            {t('eventStaff.inviteDialog.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={create.isPending}
            aria-busy={create.isPending || undefined}
          >
            {t('eventStaff.inviteDialog.submit')}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="kore-collaborators__form">
        {dailyLimitNotice && (
          <Alert tone="danger">{t(`eventStaff.errors.dailyLimit.${audience}`)}</Alert>
        )}
        <FormField
          label={t('eventStaff.inviteDialog.email')}
          {...(error && { hint: error, hintTone: 'danger' as const })}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              autoComplete="email"
              placeholder={t('eventStaff.inviteDialog.placeholder')}
              aria-describedby={describedBy}
              invalid={invalid}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setError(undefined);
                setDailyLimitNotice(false);
              }}
            />
          )}
        </FormField>
        {suggestions.length > 0 && (
          <div className="kore-collaborators__suggestions">
            <p className="kore-collaborators__help">{t('eventStaff.inviteDialog.suggestions')}</p>
            <div className="kore-collaborators__suggestion-list">
              {suggestions.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="secondary"
                  className="kore-collaborators__suggestion"
                  onClick={() => {
                    setEmail(suggestion);
                    setError(undefined);
                    setDailyLimitNotice(false);
                  }}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        )}
      </form>
    </Dialog>
  );
}
