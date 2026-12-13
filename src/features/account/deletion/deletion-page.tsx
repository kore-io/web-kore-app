import { Alert, Button, Input, PageHeader, Select } from '@kore-io/design';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { areaPaths } from '../../../app/area';
import { paths } from '../../../app/paths';
import {
  useMeControllerMeV1,
  useMeDeletionControllerGetPreviewV1,
} from '../../../shared/api/generated/me/me';
import type {
  AccountDeletionPreviewResponse,
  AccountDeletionSuccessorCandidateResponse,
  MeResponse,
} from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { LoadError } from '../../../shared/components/load-error';
import { FormField } from '../../../shared/components/form-field';
import { dayMonthIn, dayMonthTimeIn, oneDot, shortDayMonth } from '../../../shared/date-texts';
import { formatCents } from '../../../shared/money';
import { AccessLayout } from '../../access/components/access-layout';
import { ACCESS_TIMEZONE, coupleInSentence } from './deletion-texts';
import { useRequestAccountDeletion } from './use-request-account-deletion';

const LIVE = ['published', 'post_event', 'grace'];

/**
 * Excluir minha conta (`/conta/excluir`; Conta RN08 a RN14; Pena W2a): o que sai e o que fica,
 * com as datas que a API calcula (o web não calcula prazo), as travas, a oferta do Desistir,
 * o saldo do indicador e o e-mail digitado. Nada muda antes de confirmar.
 */
export function AccountDeletionPage() {
  const { t } = useTranslation('account');
  const me = useMeControllerMeV1();
  const preview = useMeDeletionControllerGetPreviewV1({ query: { enabled: me.isSuccess } });
  if (me.error instanceof ApiError && me.error.status === 401) {
    return (
      <Navigate to={`${paths.signIn}?next=${encodeURIComponent(paths.accountDeletion)}`} replace />
    );
  }
  // Já agendada (em outro aparelho ou depois do pedido): a Minha conta tem a faixa e o Cancelar.
  if (me.data?.user.deletion) return <Navigate to={paths.account} replace />;
  const notAllowed = apiErrorCode({ error: preview.error }) === 'ACCOUNT_DELETION_NOT_ALLOWED';
  return (
    <AccessLayout showLegal={false} pitch="none">
      {notAllowed ? (
        <div className="kore-account">
          <PageHeader title={t('deletion.title')} />
          <Alert tone="danger" role="alert">
            {t('deletion.errors.notAllowed')}
          </Alert>
        </div>
      ) : me.isError || preview.isError ? (
        <LoadError
          onRetry={() => {
            void me.refetch();
            void preview.refetch();
          }}
        />
      ) : me.data && preview.data ? (
        <DeletionGuide me={me.data} preview={preview.data} />
      ) : (
        <p className="kore-account__text" role="status">
          {t('deletion.loading')}
        </p>
      )}
    </AccessLayout>
  );
}

function DeletionGuide({
  me,
  preview,
}: {
  me: MeResponse;
  preview: AccountDeletionPreviewResponse;
}) {
  const { t } = useTranslation('account');
  const request = useRequestAccountDeletion();
  const [typed, setTyped] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const [successorId, setSuccessorId] = useState('');
  // Quem saiu da lista na releitura deixa de estar escolhido.
  const successor = preview.successorCandidates.find((item) => item.userId === successorId);
  const now = new Date();
  const email = me.user.email;
  const accountDate = shortDayMonth({ day: preview.accountDeletionDate, now });
  const held = preview.holds.length > 0;
  const membershipOf = (weddingId: string) =>
    me.memberships.find((membership) => membership.weddingId === weddingId);
  const weddings = preview.weddings.filter((wedding) => !wedding.ownerless);
  const ownerless = preview.weddings.filter((wedding) => wedding.ownerless);
  const siteOffNow = weddings.filter((wedding) => {
    const status = membershipOf(wedding.weddingId)?.lifecycle.status;
    return (
      wedding.outcome === 'deleted' &&
      !wedding.otherOwnerRequested &&
      status !== undefined &&
      LIVE.includes(status)
    );
  });

  // O Cancelar de uma troca do e-mail segura a exclusão (484(3)): a data vem do /me ou do 409.
  const windowUntil = me.user.emailChange?.cancelableUntil ?? null;
  const lockedUntil =
    request.failure?.kind === 'recentAccessChange'
      ? request.failure.availableAt
      : windowUntil !== null && Date.parse(windowUntil) > now.getTime()
        ? windowUntil
        : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lockedUntil !== null) return;
    if (typed.trim().toLowerCase() !== email.toLowerCase()) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    request.submit({
      email: typed.trim(),
      ...(successor && { successorUserId: successor.userId }),
    });
  }

  const emailError =
    mismatch || request.failure?.kind === 'mismatch'
      ? t('deletion.confirm.mismatch', { email })
      : undefined;

  return (
    <div className="kore-account kore-account-deletion">
      <PageHeader title={t('deletion.title')} description={t('deletion.intro')} />

      <section className="kore-account__section" aria-labelledby="kore-deletion-timeline">
        <h2 id="kore-deletion-timeline" className="kore-account__title">
          {t('deletion.timeline.title')}
        </h2>
        <ul className="kore-account-deletion__list">
          <li>{t('deletion.timeline.now')}</li>
          {siteOffNow.map((wedding) => (
            <li key={wedding.weddingId}>
              {t('deletion.timeline.siteNow', { couple: coupleInSentence(wedding.name) })}
            </li>
          ))}
          <li>
            {oneDot(
              t(held ? 'deletion.timeline.accountHeld' : 'deletion.timeline.account', {
                date: accountDate,
              }),
            )}
          </li>
        </ul>
      </section>

      {weddings.length > 0 && (
        <section className="kore-account__section">
          <ul className="kore-account-deletion__list">
            {weddings.map((wedding) => {
              const couple = coupleInSentence(wedding.name);
              const date = shortDayMonth({
                day: wedding.deletionDate ?? preview.accountDeletionDate,
                now,
              });
              const key =
                wedding.outcome === 'kept'
                  ? membershipOf(wedding.weddingId)?.role === 'collaborator'
                    ? 'keptPlanner'
                    : 'kept'
                  : wedding.otherOwnerRequested
                    ? 'otherOwnerRequested'
                    : preview.holds.some((hold) => hold.weddingName === wedding.name)
                      ? 'deletedHeld'
                      : 'deleted';
              return (
                <li key={wedding.weddingId}>
                  {oneDot(t(`deletion.weddings.${key}`, { couple, date }))}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {ownerless.length > 0 && (
        <section className="kore-account__section" aria-labelledby="kore-deletion-ownerless">
          <h2 id="kore-deletion-ownerless" className="kore-account__title">
            {t('deletion.ownerless.title')}
          </h2>
          <ul className="kore-account-deletion__list">
            {ownerless.map((wedding) => {
              const date = shortDayMonth({
                day: wedding.deletionDate ?? preview.accountDeletionDate,
                now,
              });
              return (
                <li key={wedding.weddingId}>
                  {oneDot(
                    wedding.eventDate
                      ? t('deletion.ownerless.item', {
                          couple: wedding.name,
                          eventDate: shortDayMonth({ day: wedding.eventDate, now }),
                          date,
                        })
                      : t('deletion.ownerless.noDate', { couple: wedding.name, date }),
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {held && (
        <section className="kore-account__section" aria-labelledby="kore-deletion-holds">
          <h2 id="kore-deletion-holds" className="kore-account__title">
            {t('deletion.holds.title')}
          </h2>
          <p className="kore-account__text">
            {oneDot(t('deletion.holds.description', { date: accountDate }))}
          </p>
          <ul className="kore-account-deletion__list">
            {preview.holds.map((hold) => {
              const text = oneDot(
                hold.until === null
                  ? t(`deletion.holds.open.${hold.kind}`)
                  : t(`deletion.holds.dated.${hold.kind}`, {
                      date: dayMonthIn({ at: hold.until, timezone: ACCESS_TIMEZONE, now }),
                    }),
              );
              return (
                <li key={`${hold.kind}-${hold.weddingName ?? ''}`}>
                  {hold.weddingName
                    ? t('deletion.holds.withWedding', { couple: hold.weddingName, text })
                    : text}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {preview.refundOffers.length > 0 && (
        <section className="kore-account__section" aria-labelledby="kore-deletion-refund">
          <h2 id="kore-deletion-refund" className="kore-account__title">
            {t('deletion.refund.title')}
          </h2>
          {preview.refundOffers.map((offer) => {
            const isPlanner = membershipOf(offer.weddingId)?.role === 'collaborator';
            const base = isPlanner
              ? paths.plannerWedding.replace(':weddingId', encodeURIComponent(offer.weddingId))
              : paths.coupleArea;
            return (
              <div key={offer.paymentId} className="kore-account-deletion__offer">
                <p className="kore-account__text">
                  {oneDot(
                    t('deletion.refund.text', {
                      couple: coupleInSentence(offer.weddingName),
                      date: dayMonthIn({ at: offer.until, timezone: ACCESS_TIMEZONE, now }),
                    }),
                  )}
                </p>
                <Button variant="secondary" asChild>
                  <Link to={areaPaths(base).billing}>{t('deletion.refund.action')}</Link>
                </Button>
              </div>
            );
          })}
        </section>
      )}

      {preview.payout !== null && preview.payout.balanceCents > 0 && (
        <PayoutBlock me={me} payout={preview.payout} now={now} />
      )}

      <form className="kore-account__form" onSubmit={submit} noValidate>
        <SuccessorChoice
          candidates={preview.successorCandidates}
          value={successor?.userId ?? ''}
          invalid={request.failure?.kind === 'invalidSuccessor'}
          onChange={(userId) => {
            setSuccessorId(userId);
            request.clearFailure();
          }}
        />
        <FormField
          label={t('deletion.confirm.label', { email })}
          {...(emailError !== undefined && { hint: emailError, hintTone: 'danger' as const })}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="email"
              type="email"
              autoComplete="off"
              inputMode="email"
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
                setMismatch(false);
                request.clearFailure();
              }}
              invalid={invalid}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
        {lockedUntil !== null && (
          <p className="kore-account__hint" id="kore-deletion-locked">
            {t('deletion.recentEmailChange', {
              dateTime: dayMonthTimeIn({ at: lockedUntil, timezone: null, now }),
            })}
          </p>
        )}
        {request.failure?.kind === 'notAllowed' && (
          <Alert tone="danger" role="alert">
            {t('deletion.errors.notAllowed')}
          </Alert>
        )}
        {request.failure?.kind === 'scheduled' && (
          <Alert tone="danger" role="alert">
            {t('deletion.errors.scheduled')}
          </Alert>
        )}
        {request.failure?.kind === 'generic' && (
          <Alert tone="danger" role="alert">
            <GenericError />
          </Alert>
        )}
        <div className="kore-account-deletion__actions">
          <Button
            type="submit"
            size="lg"
            variant="destructive"
            aria-disabled={lockedUntil !== null || undefined}
            {...(lockedUntil !== null && { 'aria-describedby': 'kore-deletion-locked' })}
            disabled={request.pending}
          >
            {t('deletion.confirm.submit')}
          </Button>
          <Button variant="secondary" size="lg" asChild>
            <Link to={paths.account}>{t('deletion.confirm.back')}</Link>
          </Button>
        </div>
      </form>
    </div>
  );
}

/**
 * Quem passa a responder pela assessoria quando a dona sai (484(15)(B); Pena W5, B): opcional,
 * e só aparece quando há quem indicar.
 */
function SuccessorChoice({
  candidates,
  value,
  invalid,
  onChange,
}: {
  candidates: AccountDeletionSuccessorCandidateResponse[];
  value: string;
  invalid: boolean;
  onChange: (userId: string) => void;
}) {
  const { t } = useTranslation('account');
  const descriptionId = useId();
  const errorId = useId();
  if (candidates.length === 0 && !invalid) return null;
  // Como na escolha do Admin: nome e e-mail; sem nome, só o e-mail.
  const optionText = ({ name, email }: AccountDeletionSuccessorCandidateResponse) =>
    name ? t('deletion.successor.option', { name, email }) : email;
  return (
    <section className="kore-account__section" aria-labelledby="kore-deletion-successor">
      <h2 id="kore-deletion-successor" className="kore-account__title">
        {t('deletion.successor.title')}
      </h2>
      <p id={descriptionId} className="kore-account__text">
        {t('deletion.successor.description')}
      </p>
      {candidates.length > 0 && (
        <FormField label={t('deletion.successor.label')}>
          {({ id }) => (
            <Select
              id={id}
              value={value}
              aria-describedby={invalid ? `${descriptionId} ${errorId}` : descriptionId}
              aria-invalid={invalid || undefined}
              onChange={(event) => onChange(event.target.value)}
            >
              <option value="">{t('deletion.successor.none')}</option>
              {candidates.map((candidate) => (
                <option key={candidate.userId} value={candidate.userId}>
                  {optionText(candidate)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      )}
      {invalid && (
        <p
          id={errorId}
          className="kore-form-field__hint kore-form-field__hint--danger"
          role="alert"
        >
          {t('deletion.successor.invalid')}
        </p>
      )}
    </section>
  );
}

/** O texto de rede já aprovado do Entrar (Voz, decisão 157(3)). */
function GenericError() {
  const { t } = useTranslation('access');
  return (
    <>
      <strong>{t('alerts.generic.title')}</strong> {t('alerts.generic.description')}
    </>
  );
}

function PayoutBlock({
  me,
  payout,
  now,
}: {
  me: MeResponse;
  payout: NonNullable<AccountDeletionPreviewResponse['payout']>;
  now: Date;
}) {
  const { t } = useTranslation('account');
  // O vendedor não é convidado a cadastrar (484(7)): vê o saldo guardado e o privacidade@.
  const seller = me.referrer?.kind === 'seller';
  const available = payout.balanceCents - payout.pendingCents;
  return (
    <section className="kore-account__section" aria-labelledby="kore-deletion-payout">
      <h2 id="kore-deletion-payout" className="kore-account__title">
        {t('deletion.payout.title')}
      </h2>
      {seller ? (
        <p className="kore-account__text">
          {t('deletion.payout.vendor', { amount: formatCents({ cents: payout.balanceCents }) })}
        </p>
      ) : (
        <>
          {payout.installmentsCents > 0 ? (
            <InstallmentsPayout payout={payout} available={available} now={now} />
          ) : (
            <>
              {available > 0 && (
                <p className="kore-account__text">
                  {t('deletion.payout.balance', { amount: formatCents({ cents: available }) })}
                </p>
              )}
              {payout.pendingCents > 0 && (
                <p className="kore-account__text">
                  {payout.expectedDate !== null
                    ? oneDot(
                        t('deletion.payout.pending', {
                          amount: formatCents({ cents: payout.pendingCents }),
                          date: dayMonthIn({
                            at: payout.expectedDate,
                            timezone: ACCESS_TIMEZONE,
                            now,
                          }),
                        }),
                      )
                    : t('deletion.payout.pendingNoDate', {
                        amount: formatCents({ cents: payout.pendingCents }),
                      })}
                </p>
              )}
            </>
          )}
          {(!payout.hasTaxId || !payout.hasPixKey) && (
            <>
              <p className="kore-account__text">{t('deletion.payout.noData')}</p>
              <Button variant="secondary" asChild>
                <Link to={paths.plannerPayoutData}>{t('deletion.payout.register')}</Link>
              </Button>
            </>
          )}
        </>
      )}
    </section>
  );
}

/** O fim da chave do texto sem data, pelo motivo que a prévia dá (526(2)). */
const NO_DATE = { late: 'Late', held: 'Held', blocked: 'Blocked' } as const;

/**
 * O repasse de quem tem partes do cartão a receber (decisões 524(4) e 526): dois repasses, ou um
 * só no fim, com a previsão da última parte ou o motivo de não haver data.
 */
function InstallmentsPayout({
  payout,
  available,
  now,
}: {
  payout: NonNullable<AccountDeletionPreviewResponse['payout']>;
  available: number;
  now: Date;
}) {
  const { t } = useTranslation('account');
  const { expectedDate, noDateReason } = payout;
  /** A frase do repasse que espera a última parte: o único (`partsOnly`) ou o segundo (`two.final`). */
  const lastPayout = ({ key, cents }: { key: 'partsOnly' | 'two.final'; cents: number }) => {
    const amount = formatCents({ cents });
    if (expectedDate !== null) {
      const date = dayMonthIn({ at: expectedDate, timezone: ACCESS_TIMEZONE, now });
      return oneDot(t(`deletion.payout.${key}`, { amount, date }));
    }
    return noDateReason === null
      ? t('deletion.payout.pendingNoDate', { amount })
      : t(`deletion.payout.${key}${NO_DATE[noDateReason]}`, { amount });
  };
  return (
    <>
      {payout.twoPayouts ? (
        <>
          <p className="kore-account__text">{t('deletion.payout.two.intro')}</p>
          <ol className="kore-account__steps">
            <li>
              {t(`deletion.payout.two.${payout.firstPayoutWaits ? 'firstWaiting' : 'first'}`, {
                amount: formatCents({ cents: available }),
              })}
            </li>
            <li>{lastPayout({ key: 'two.final', cents: payout.installmentsCents })}</li>
          </ol>
          <p className="kore-account__text">{t('deletion.payout.two.between')}</p>
        </>
      ) : (
        <p className="kore-account__text">
          {lastPayout({ key: 'partsOnly', cents: payout.balanceCents })}
        </p>
      )}
      <p className="kore-account__text">{t('deletion.payout.partsWhy')}</p>
      <p className="kore-account__text">{t('deletion.payout.kept')}</p>
    </>
  );
}
