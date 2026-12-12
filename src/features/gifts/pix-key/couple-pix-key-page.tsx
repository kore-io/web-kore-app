import { useFrozenAction, useFrozenError } from '../../account/freeze/use-account-freeze';
import { ActionReason } from '../../account/freeze/frozen-notice';
import { Alert, Badge, Button, EmptyState, Spinner, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useArea, useAreaPaths } from '../../../app/area';
import {
  getPixKeyControllerReadV1QueryKey,
  usePixKeyControllerPreviewV1,
  usePixKeyControllerReadV1,
  usePixKeyControllerRequestV1,
} from '../../../shared/api/generated/gifts/gifts';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type {
  PixQrPreviewResponse,
  WeddingPixKeyPending,
  WeddingPixKeyResponse,
} from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { dayAndTimeIn, dayMonthTimeIn } from '../../../shared/date-texts';
import { useWeddingTimezone } from '../../../shared/use-wedding-timezone';
import { useRequestReauth } from '../../access/hooks/use-request-reauth';
import { isSessionRecent, OPEN_SESSION_MS } from '../../access/reauth';
import {
  lockedProps,
  useErrorMessage,
  useWriteLock,
  WriteLockReason,
} from '../../billing/lifecycle/blocked';
import { useActiveWedding } from '../../guests/hooks/use-active-wedding';
import {
  CancelCouplePixKeyDialog,
  ChangeCouplePixKeyDialog,
  ChangeHolderDialog,
  SignOutAllDevicesDialog,
} from './couple-pix-key-dialogs';
import { CouplePixKeyFields } from './pix-key-form-fields';
import { ActiveKeyDetails } from './pix-key-shown';
import {
  EMPTY_COUPLE_PIX_KEY,
  isAccessLockActive,
  mapCouplePixKeyError,
  validateCouplePixKey,
  type CouplePixKeyFieldErrors,
  type CouplePixKeyFormValues,
  type NormalizedCouplePixKey,
} from './pix-key-validation';
import { QrReaderPanel } from './qr-reader-panel';
import { QrTestPanel } from './qr-test-panel';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const LOCK_ID = 'kore-couple-pix-key-locked';

function shortDayTimeIn({ at, timezone }: { at: string; timezone: string | null }): string {
  const { date, time } = dayAndTimeIn({ at, timezone });
  return `${date} às ${time}`;
}

/**
 * Presentes › Chave Pix (`/app/presentes/chave-pix` e área da colaboradora; G1 RN01 a RN12,
 * RN15, RN16 e RN19; decisões 375, 379, 380, 381, 382, 383 e 396).
 */
export function CouplePixKeyPage() {
  const { weddingId, role } = useActiveWedding();
  if (!weddingId) return null;
  return <CouplePixKeyView weddingId={weddingId} isOwner={role === 'owner'} />;
}

interface PendingTestState {
  mode: 'first' | 'change';
  data: NormalizedCouplePixKey;
  preview: PixQrPreviewResponse;
}

function CouplePixKeyView({ weddingId, isOwner }: { weddingId: string; isOwner: boolean }) {
  const { t } = useTranslation('gifts');
  const timezone = useWeddingTimezone({ weddingId });
  const pixKey = usePixKeyControllerReadV1(weddingId);
  const { support } = useArea();

  if (pixKey.isError) {
    return <LoadErrorNotice onRetry={() => void pixKey.refetch()} />;
  }
  if (!pixKey.data) {
    return (
      <div className="kore-pix-key__loading">
        <Spinner label={t('pixKey.loading')} />
      </div>
    );
  }

  // Suporte no Ver como o casal (G1 RN12): nunca vê dados da chave.
  if (pixKey.data.restricted) {
    return <EmptyState icon={<Lock />} title={t('pixKey.restricted')} />;
  }

  // No Ver como o casal, quem recebe a chave é o Admin, que vê a tela das pessoas donas, em
  // leitura (RN12), embora a área o trate como colaboradora.
  if (!isOwner && !support) {
    return <CollaboratorPixKeyView data={pixKey.data} timezone={timezone} />;
  }

  return <OwnerPixKeyView weddingId={weddingId} data={pixKey.data} timezone={timezone} />;
}

/** Visão Somente leitura da colaboradora (G1 RN01; decisões 375 D1, 379(a), 380(2), 396). */
function CollaboratorPixKeyView({
  data,
  timezone,
}: {
  data: WeddingPixKeyResponse;
  timezone: string | null;
}) {
  const { t } = useTranslation('gifts');
  const headingId = useId();
  const { current, changeInProgressUntil } = data;

  if (!current) {
    return (
      <section className="kore-pix-key__card" aria-labelledby={headingId}>
        <div className="kore-pix-key__card-header">
          <h2 id={headingId} className="kore-pix-key__title">
            {t('pixKey.title')}
          </h2>
          <Badge tone="neutral">{t('pixKey.readOnly')}</Badge>
        </div>
        <p className="kore-pix-key__value">{t('pixKey.collaboratorNoKeyTitle')}</p>
        <p className="kore-pix-key__hint">{t('pixKey.collaboratorNoKey')}</p>
      </section>
    );
  }

  return (
    <section className="kore-pix-key__card kore-pix-key__section" aria-labelledby={headingId}>
      <div className="kore-pix-key__card-header">
        <h2 id={headingId} className="kore-pix-key__title">
          {t('pixKey.title')}
        </h2>
        <Badge tone="neutral">{t('pixKey.readOnly')}</Badge>
      </div>
      <ActiveKeyDetails item={current} />
      {changeInProgressUntil && (
        <Alert tone="info">
          {t('pixKey.collaboratorChangeInProgress', {
            date: dayAndTimeIn({ at: changeInProgressUntil, timezone }).date,
          })}
        </Alert>
      )}
      <p className="kore-pix-key__hint">{t('pixKey.collaboratorChange')}</p>
    </section>
  );
}

/** Visão completa das pessoas donas (G1 RN02 a RN10, RN15 e RN19). */
function OwnerPixKeyView({
  weddingId,
  data,
  timezone,
}: {
  weddingId: string;
  data: WeddingPixKeyResponse;
  timezone: string | null;
}) {
  const area = useAreaPaths();
  const { t } = useTranslation('gifts');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const requestReauth = useRequestReauth();
  const queryClient = useQueryClient();
  const lock = useWriteLock();
  const freeze = useFrozenAction({ lock });
  const handleFrozen = useFrozenError();
  // No Ver como o casal, o motivo é o de ser só do casal (decisões 437(9) e 438(4)).
  const onlyCouple =
    lock.kind === 'support'
      ? t(data.current ? 'pixKey.onlyCoupleChange' : 'pixKey.onlyCoupleRegister')
      : null;
  const lockReason = onlyCouple ? (
    <p id={LOCK_ID} className="kore-write-lock">
      {onlyCouple}
    </p>
  ) : freeze.frozen ? (
    <ActionReason action={freeze} id={LOCK_ID} />
  ) : (
    <WriteLockReason id={LOCK_ID} />
  );
  const me = useMeControllerMeV1();
  const previewMutation = useOneRequest(usePixKeyControllerPreviewV1());
  const requestMutation = useOneRequest(usePixKeyControllerRequestV1());
  const firstReauthSent = useRef(false);

  // Formulário da 1ª chave (preservado ao clicar "O nome está errado" no Teste o QR).
  const [firstValues, setFirstValues] = useState<CouplePixKeyFormValues>(EMPTY_COUPLE_PIX_KEY);
  const [firstQrFilled, setFirstQrFilled] = useState(false);
  const [firstErrors, setFirstErrors] = useState<CouplePixKeyFieldErrors>({});
  const [firstBannerError, setFirstBannerError] = useState<string | null>(null);
  const [firstBlockedUntil, setFirstBlockedUntil] = useState<string | null>(null);

  // Estado do Dialog Trocar chave (preservado ao voltar de "O nome está errado").
  const [changeOpen, setChangeOpen] = useState(false);
  const [changeValues, setChangeValues] = useState<CouplePixKeyFormValues>(EMPTY_COUPLE_PIX_KEY);
  const [changeQrFilled, setChangeQrFilled] = useState(false);

  // Estado do Dialog Mudar nome ou cidade.
  const [holderOpen, setHolderOpen] = useState(false);

  // Estado de "Teste o QR no seu banco" (na própria tela, RN04).
  const [testState, setTestState] = useState<PendingTestState | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Estado de cancelamento e destaque pós-cancelamento ("Sair de todos os aparelhos").
  const [cancelOpen, setCancelOpen] = useState(false);
  const [justCanceled, setJustCanceled] = useState(false);
  const [signOutAllOpen, setSignOutAllOpen] = useState(false);

  const { current, pending, history, recentAccessChangeUntil, recentAccessChangeCause } = data;
  const now = new Date();

  const firstKeyAccessLocked = isAccessLockActive({
    until: firstBlockedUntil ?? recentAccessChangeUntil,
    cause: firstBlockedUntil ? 'access_email' : recentAccessChangeCause,
    operation: 'first',
    now,
  });
  const firstLockDate = firstBlockedUntil ?? recentAccessChangeUntil;

  const changeAccessLocked = isAccessLockActive({
    until: recentAccessChangeUntil,
    cause: recentAccessChangeCause,
    operation: 'change',
    now,
  });

  // G1 RN04 e decisão 411: o novo login é pedido ao abrir o formulário de cadastro (com 5
  // minutos de folga), antes de digitar. A
  // decisão vale para a abertura inteira (o Teste o QR volta ao mesmo formulário): se a sessão
  // passar dos 10 minutos com a pessoa digitando, quem segura é o `403 REAUTH_REQUIRED`.
  const noKey = !current && !pending;
  const [reauthOnOpen, setReauthOnOpen] = useState<boolean | null>(null);

  if (!noKey && reauthOnOpen !== null) {
    setReauthOnOpen(null);
  } else if (noKey && reauthOnOpen === null && me.data) {
    setReauthOnOpen(
      !lock.locked &&
        !freeze.frozen &&
        !firstKeyAccessLocked &&
        !isSessionRecent({
          authenticatedAt: me.data.authenticatedAt,
          now,
          maxAgeMs: OPEN_SESSION_MS,
        }),
    );
  }

  const needsFirstKeyReauth = noKey && reauthOnOpen === true;

  useEffect(() => {
    if (!needsFirstKeyReauth || firstReauthSent.current) return;
    firstReauthSent.current = true;
    requestReauth({ message: t('pixKey.reauth.first') });
  }, [needsFirstKeyReauth, requestReauth, t]);

  // G1 RN04 e RN05: os Dialogs que mexem na chave também pedem o novo login ao abrir.
  function openWithRecentSession({ message, open }: { message: string; open: () => void }) {
    if (
      me.data &&
      !isSessionRecent({ authenticatedAt: me.data.authenticatedAt, maxAgeMs: OPEN_SESSION_MS })
    ) {
      requestReauth({ message });
      return;
    }
    open();
  }

  function handleFirstPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { data: valid, errors } = validateCouplePixKey({ values: firstValues, t });
    if (!valid) {
      setFirstErrors(errors);
      return;
    }
    setFirstErrors({});
    setFirstBannerError(null);

    previewMutation.mutate(
      { weddingId, data: valid },
      {
        onSuccess: (preview) => {
          setTestError(null);
          setTestState({ mode: 'first', data: valid, preview });
        },
        onError: (failure) => {
          const outcome = mapCouplePixKeyError({
            error: failure,
            keyType: valid.keyType,
            isPreview: true,
            t,
          });
          if (outcome.kind === 'reauth') {
            requestReauth({ message: t('pixKey.reauth.first') });
          } else if (outcome.kind === 'recentAccessChange') {
            setFirstBlockedUntil(outcome.availableAt);
          } else if (outcome.kind === 'changePending') {
            void queryClient.invalidateQueries({
              queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
            });
            showToast({ tone: 'danger', message: t('pixKey.errors.changePending') });
          } else if (outcome.kind === 'rateLimited') {
            setFirstBannerError(outcome.message);
          } else if (outcome.kind === 'field') {
            setFirstErrors({ [outcome.field]: outcome.message });
          } else {
            showToast({ tone: 'danger', message: errorMessage(failure) });
          }
        },
      },
    );
  }

  function handleConfirmTestedQr() {
    if (!testState) return;
    setTestError(null);
    const { mode, data: payload } = testState;

    requestMutation.mutate(
      { weddingId, data: payload },
      {
        onSuccess: () => {
          setTestState(null);
          setJustCanceled(false);
          if (mode === 'first') {
            setFirstValues(EMPTY_COUPLE_PIX_KEY);
            setFirstQrFilled(false);
          } else {
            setChangeValues(EMPTY_COUPLE_PIX_KEY);
            setChangeQrFilled(false);
          }
          void queryClient.invalidateQueries({
            queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
          });
        },
        onError: (failure) => {
          if (handleFrozen(failure)) {
            setTestState(null);
            return;
          }
          const outcome = mapCouplePixKeyError({
            error: failure,
            keyType: payload.keyType,
            t,
          });
          if (outcome.kind === 'reauth') {
            requestReauth({
              message: t(mode === 'first' ? 'pixKey.reauth.first' : 'pixKey.reauth.change'),
            });
          } else if (outcome.kind === 'recentAccessChange') {
            setTestState(null);
            if (mode === 'first') {
              setFirstBlockedUntil(outcome.availableAt);
            } else {
              void queryClient.invalidateQueries({
                queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
              });
            }
          } else if (outcome.kind === 'changePending') {
            setTestState(null);
            void queryClient.invalidateQueries({
              queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
            });
            showToast({ tone: 'danger', message: t('pixKey.errors.changePending') });
          } else if (outcome.kind === 'rateLimited') {
            setTestError(outcome.message);
          } else if (outcome.kind === 'field') {
            setTestState(null);
            if (mode === 'first') {
              setFirstErrors({ [outcome.field]: outcome.message });
            } else {
              setChangeOpen(true);
            }
            showToast({ tone: 'danger', message: outcome.message });
          } else {
            setTestError(errorMessage(failure));
          }
        },
      },
    );
  }

  function handleWrongName() {
    if (!testState) return;
    const mode = testState.mode;
    setTestState(null);
    setTestError(null);
    if (mode === 'change') {
      setChangeOpen(true);
    }
  }

  // Estado "Teste o QR no seu banco" substitui o formulário na própria tela (G1 RN04).
  if (testState) {
    return (
      <div className="kore-pix-key">
        <QrTestPanel
          qrSvg={testState.preview.qrSvg}
          holderName={testState.data.holderName}
          submitting={requestMutation.isPending}
          error={testError}
          onConfirm={handleConfirmTestedQr}
          onWrongName={handleWrongName}
        />
      </div>
    );
  }

  // A caminho do Entrar, nada na tela: não há o que carregar, e o formulário não aparece.
  if (needsFirstKeyReauth) return null;

  const hasHistory = (history?.length ?? 0) > 0;

  return (
    <div className="kore-pix-key">
      {/* Destaque pós-cancelamento no app (G1 RN10 e Telas). */}
      {justCanceled && (
        <Alert tone="warning" className="kore-pix-key__notice" title={t('pixKey.afterCancel.text')}>
          <div className="kore-pix-key__after-cancel-action">
            <Button variant="secondary" size="sm" onClick={() => setSignOutAllOpen(true)}>
              {t('pixKey.afterCancel.action')}
            </Button>
          </div>
        </Alert>
      )}

      {/* Aviso de confirmação por e-mail quando há pendência em pending_confirmation. */}
      {pending?.status === 'pending_confirmation' && <PendingConfirmationAlert pending={pending} />}

      {/* Sem chave ativa e sem pendência: formulário de cadastro da primeira chave. */}
      {!current && !pending && (
        <section className="kore-pix-key__card kore-pix-key__section">
          <p className="kore-pix-key__value">{t('pixKey.noKeyIntro')}</p>

          {firstKeyAccessLocked && firstLockDate && (
            <Alert tone="warning" title={t('pixKey.recentAccessChange.first.title')}>
              {t('pixKey.recentAccessChange.first.text', {
                date: dayMonthTimeIn({ at: firstLockDate, timezone, now }),
              })}
            </Alert>
          )}

          {firstBannerError && <Alert tone="danger">{firstBannerError}</Alert>}

          {firstQrFilled && <Alert tone="info">{t('pixKey.fields.qrFilledNotice')}</Alert>}

          <QrReaderPanel
            weddingId={weddingId}
            disabled={lock.locked || firstKeyAccessLocked || previewMutation.isPending}
            onFilled={(qr) => {
              setFirstValues({
                keyType: qr.keyType,
                key: qr.key,
                holderName: qr.holderName,
                city: qr.city,
              });
              setFirstQrFilled(true);
              setFirstErrors({});
            }}
          />

          <form className="kore-pix-key__form" noValidate onSubmit={handleFirstPreview}>
            <CouplePixKeyFields
              values={firstValues}
              errors={firstErrors}
              qrFilled={firstQrFilled}
              disabled={lock.locked || firstKeyAccessLocked || previewMutation.isPending}
              onChange={(next) => {
                setFirstValues(next);
                if (Object.keys(firstErrors).length > 0) setFirstErrors({});
              }}
            />

            {!firstKeyAccessLocked && (
              <div className="kore-pix-key__actions">
                <Button
                  type="submit"
                  disabled={previewMutation.isPending}
                  aria-busy={previewMutation.isPending || undefined}
                  {...lockedProps({ locked: lock.locked, id: LOCK_ID })}
                  {...(freeze.frozen && freeze.props({ id: LOCK_ID }))}
                >
                  {t('pixKey.qrTest.action')}
                </Button>
                {lockReason}
              </div>
            )}
          </form>
        </section>
      )}

      {/* Cartão da chave ativa e/ou pendência (primeira chave aguardando, troca, nome ou cidade). */}
      {(current || pending) && (
        <section className="kore-pix-key__card kore-pix-key__section">
          <h2 className="kore-pix-key__title">{t('pixKey.title')}</h2>

          {current && <ActiveKeyDetails item={current} />}

          {pending && (
            <PendingKeyBlock pending={pending} timezone={timezone} hasCurrent={Boolean(current)} />
          )}

          {/* Trava de 48 h para troca e nome/cidade quando já existe chave ativa e sem pendência. */}
          {current && !pending && changeAccessLocked && recentAccessChangeUntil && (
            <Alert tone="warning" title={t('pixKey.recentAccessChange.change.title')}>
              {t('pixKey.recentAccessChange.change.text', {
                date: dayMonthTimeIn({ at: recentAccessChangeUntil, timezone, now }),
              })}
            </Alert>
          )}

          {/* Com troca de chave em andamento, o nome e a cidade só mudam junto com ela (RN08). */}
          {current && pending && pending.kind === 'change' && (
            <p className="kore-pix-key__hint">{t('pixKey.pending.holderBlockedByChange')}</p>
          )}

          <div className="kore-pix-key__card-actions">
            {pending ? (
              <Button
                variant="secondary"
                onClick={() => setCancelOpen(true)}
                {...lockedProps({ locked: lock.locked, id: LOCK_ID })}
              >
                {t(
                  pending.kind === 'first'
                    ? 'pixKey.actions.cancelFirst'
                    : pending.kind === 'holder'
                      ? 'pixKey.actions.cancelHolder'
                      : 'pixKey.actions.cancelChange',
                )}
              </Button>
            ) : (
              current &&
              !changeAccessLocked && (
                <>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      openWithRecentSession({
                        message: t('pixKey.reauth.change'),
                        open: () => {
                          setChangeValues(EMPTY_COUPLE_PIX_KEY);
                          setChangeQrFilled(false);
                          setChangeOpen(true);
                        },
                      })
                    }
                    {...lockedProps({ locked: lock.locked, id: LOCK_ID })}
                    {...(freeze.frozen && freeze.props({ id: LOCK_ID }))}
                  >
                    {t('pixKey.actions.changeKey')}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      openWithRecentSession({
                        message: t('pixKey.reauth.holder'),
                        open: () => setHolderOpen(true),
                      })
                    }
                    {...lockedProps({ locked: lock.locked, id: LOCK_ID })}
                    {...(freeze.frozen && freeze.props({ id: LOCK_ID }))}
                  >
                    {t('pixKey.actions.changeHolder')}
                  </Button>
                </>
              )
            )}

            {hasHistory && (
              <Link className="kore-pix-key__history-link" to={area.giftsPixKeyHistory}>
                {t('pixKey.actions.history')}
              </Link>
            )}
          </div>

          {lockReason}
        </section>
      )}

      <ChangeCouplePixKeyDialog
        open={changeOpen}
        weddingId={weddingId}
        timezone={timezone}
        values={changeValues}
        qrFilled={changeQrFilled}
        onValuesChange={setChangeValues}
        onQrFilled={setChangeQrFilled}
        onOpenChange={setChangeOpen}
        onPreviewReady={({ data: valid, preview }) => {
          setTestError(null);
          setTestState({ mode: 'change', data: valid, preview });
        }}
      />

      {current && (
        <ChangeHolderDialog
          key={`${current.holderName}-${current.city}-${holderOpen ? 'open' : 'closed'}`}
          open={holderOpen}
          weddingId={weddingId}
          timezone={timezone}
          initialHolderName={current.holderName}
          initialCity={current.city}
          onOpenChange={setHolderOpen}
        />
      )}

      {pending && (
        <CancelCouplePixKeyDialog
          open={cancelOpen}
          weddingId={weddingId}
          pixKeyId={pending.id}
          kind={pending.kind}
          onOpenChange={setCancelOpen}
          onCanceled={() => setJustCanceled(true)}
        />
      )}

      <SignOutAllDevicesDialog open={signOutAllOpen} onOpenChange={setSignOutAllOpen} />
    </div>
  );
}

function PendingConfirmationAlert({ pending }: { pending: WeddingPixKeyPending }) {
  const { t } = useTranslation('gifts');
  const email = pending.requestedBy.emailMasked ?? '';
  const requesterName = pending.requestedBy.firstName ?? '';

  // Quem pediu excluiu a conta: a API não manda o e-mail, e não há texto para a frase sem ele.
  if (pending.requestedBy.accountDeleted) {
    const titles = {
      first: t('pixKey.pending.firstTitle'),
      holder: t('pixKey.pending.holderTitle'),
      change: t('pixKey.pending.changeTitle'),
    };
    return <Alert tone="info" className="kore-pix-key__notice" title={titles[pending.kind]} />;
  }

  if (pending.kind === 'first') {
    return (
      <Alert tone="info" className="kore-pix-key__notice" title={t('pixKey.pending.firstTitle')}>
        {t('pixKey.pending.sent', { email })}
      </Alert>
    );
  }

  if (pending.kind === 'holder') {
    return (
      <Alert tone="info" className="kore-pix-key__notice" title={t('pixKey.pending.holderTitle')}>
        {t('pixKey.pending.holderSent', { email })}
      </Alert>
    );
  }

  // Troca aguardando confirmação: quem pediu vs a outra pessoa (Pena F7).
  return (
    <Alert tone="info" className="kore-pix-key__notice" title={t('pixKey.pending.changeTitle')}>
      {pending.requestedBy.isMe || !requesterName
        ? t('pixKey.pending.sent', { email })
        : t('pixKey.pending.changeRequestedByOther', { name: requesterName, email })}
    </Alert>
  );
}

function PendingKeyBlock({
  pending,
  timezone,
  hasCurrent,
}: {
  pending: WeddingPixKeyPending;
  timezone: string | null;
  hasCurrent: boolean;
}) {
  const { t } = useTranslation('gifts');

  if (pending.kind === 'holder') {
    return (
      <div className="kore-pix-key__row">
        <div className="kore-pix-key__row-text">
          <p className="kore-pix-key__value">
            {t('pixKey.pending.holderNew', { holder: pending.holderName, city: pending.city })}
          </p>
        </div>
        <Badge tone="warning">{t('pixKey.status.pending_confirmation')}</Badge>
      </div>
    );
  }

  return (
    <div className="kore-pix-key__pending-group">
      <div className="kore-pix-key__row">
        <div className="kore-pix-key__row-text">
          <p className="kore-pix-key__value">{pending.keyMasked}</p>
          <p className="kore-pix-key__hint">
            {t(`pixKey.fields.types.${pending.keyType}`)} · {pending.holderName} · {pending.city}
          </p>
        </div>
        {pending.status === 'pending_activation' ? (
          <Badge tone="warning">
            {t('pixKey.status.activeFrom', {
              date: shortDayTimeIn({ at: pending.activeFrom ?? pending.requestedAt, timezone }),
            })}
          </Badge>
        ) : (
          <Badge tone="warning">{t('pixKey.status.pending_confirmation')}</Badge>
        )}
      </div>
      {pending.cause === 'email_change' ? (
        // A janela da troca do e-mail de acesso (Conta RN04): a data, no lugar das 48 h.
        <p className="kore-pix-key__hint">
          {pending.activeFrom
            ? t(
                hasCurrent
                  ? 'pixKey.emailChange.text.couple'
                  : 'pixKey.emailChange.text.coupleFirst',
                { dateTime: shortDayTimeIn({ at: pending.activeFrom, timezone }) },
              )
            : t('pixKey.emailChange.noDate.couple')}
        </p>
      ) : (
        hasCurrent &&
        pending.status === 'pending_activation' && (
          <p className="kore-pix-key__hint">{t('pixKey.pending.graceWaiting')}</p>
        )
      )}
    </div>
  );
}
