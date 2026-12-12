import { useFrozenAction, useFrozenError } from '../../account/freeze/use-account-freeze';
import { ActionReason } from '../../account/freeze/frozen-notice';
import { Alert, Button, Spinner, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { areaPaths, COUPLE_AREA } from '../../../app/area';
import { paths } from '../../../app/paths';
import {
  getPixKeyControllerReadV1QueryKey,
  usePixKeyControllerConfirmV1,
  usePixKeyControllerReadV1,
} from '../../../shared/api/generated/gifts/gifts';
import {
  getMeControllerMeV1QueryKey,
  useMeControllerMeV1,
} from '../../../shared/api/generated/me/me';
import type { WeddingPixKeyPending } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { dayMonthTimeIn } from '../../../shared/date-texts';
import { useSetActiveProfile } from '../../access/api/me-active-profile';
import { AccessLayout } from '../../access/components/access-layout';
import { useErrorMessage } from '../../billing/lifecycle/blocked';
import {
  clearPendingPixKeyConfirm,
  parseConfirmLinkFragment,
  peekPendingPixKeyConfirm,
  savePendingPixKeyConfirm,
  scrubCurrentUrlFragment,
  type PixKeyConfirmLinkParams,
} from './pix-key-link-fragment';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const COUPLE_PATHS = areaPaths(COUPLE_AREA.base);

type ConfirmFailure =
  | { kind: 'expired' }
  | { kind: 'notFound' }
  | { kind: 'recentAccessChange'; availableAt: string; requestKind: 'first' | 'change' | 'holder' }
  | { kind: 'inline'; message: string };

/**
 * Confirmação da chave Pix do casal pelo link do e-mail (`/chave-pix/confirmar#w=…&t=…`;
 * G1 RN06–RN08, RN14; decisões 381(11), 382(3), 383 e 396(8)):
 * - Nunca confirma no GET; remove o fragmento da URL assim que lê;
 * - Sem sessão, guarda `{ weddingId, token }` em sessionStorage (sem vazar token em `?next=`)
 *   e leva a `/entrar?next=/chave-pix/confirmar`;
 * - Mostra a prévia do pedido (ou título/botão genéricos quando o GET vier sem pendência,
 *   para o clique no POST separar `410` de `404` conforme decisão 396(8));
 * - Após confirmar, redireciona para Presentes › Chave Pix com o Toast correspondente.
 */
export function CouplePixKeyConfirmPage() {
  const { t } = useTranslation('gifts');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirmMutation = useOneRequest(usePixKeyControllerConfirmV1());
  const { mutateAsync: setActiveProfile } = useSetActiveProfile();

  const [linkParams] = useState<PixKeyConfirmLinkParams | null>(() => {
    const hash = location.hash || (typeof window !== 'undefined' ? window.location.hash : '');
    return parseConfirmLinkFragment({ hash }) ?? peekPendingPixKeyConfirm();
  });

  const [failure, setFailure] = useState<ConfirmFailure | null>(null);
  const freeze = useFrozenAction();
  const handleFrozen = useFrozenError();

  // Limpa o `#fragmento` da barra de endereços e do location imediatamente após a leitura.
  useEffect(() => {
    scrubCurrentUrlFragment();
    if (location.hash) {
      void navigate(
        { pathname: location.pathname, search: location.search, hash: '' },
        { replace: true },
      );
    }
  }, [location.hash, location.pathname, location.search, navigate]);

  const me = useMeControllerMeV1();
  const sessionExpired = me.error instanceof ApiError && me.error.status === 401;

  // Sem sessão: guarda o destino sem expor o token na URL e passa pelo Entrar.
  useEffect(() => {
    if (!sessionExpired) return;
    if (linkParams) {
      savePendingPixKeyConfirm(linkParams);
    }
    void navigate(`${paths.signIn}?next=${encodeURIComponent(paths.pixKeyConfirm)}`, {
      replace: true,
    });
  }, [sessionExpired, linkParams, navigate]);

  // Já autenticado: limpa o handoff temporário do sessionStorage.
  useEffect(() => {
    if (!me.data) return;
    clearPendingPixKeyConfirm();
  }, [me.data]);

  const weddingId = linkParams?.weddingId ?? '';
  const pixKey = usePixKeyControllerReadV1(weddingId, {
    query: {
      enabled: Boolean(me.data && linkParams),
      retry: false,
    },
  });

  const membership = me.data?.memberships.find((item) => item.weddingId === weddingId);
  const timezone = membership?.timezone ?? null;

  async function goToPixKeyScreen() {
    if (me.data && me.data.activeProfile !== 'couple' && me.data.profiles.includes('couple')) {
      try {
        await setActiveProfile({ data: { profile: 'couple' } });
        // Esquece o /me de antes da troca: com ele, a área do casal mandaria à Seleção de
        // perfil, e a pessoa cairia no Dashboard em vez da Chave Pix.
        void queryClient.resetQueries({ queryKey: getMeControllerMeV1QueryKey() });
      } catch {
        // Se falhar, a própria área do casal redireciona ao perfil.
      }
    }
    void navigate(COUPLE_PATHS.giftsPixKey, { replace: true });
  }

  function handleConfirm(pending: WeddingPixKeyPending | null) {
    if (!linkParams) return;
    setFailure(null);
    const requestKind = pending?.kind ?? 'first';

    confirmMutation.mutate(
      { weddingId: linkParams.weddingId, data: { token: linkParams.token } },
      {
        onSuccess: (confirmed) => {
          void queryClient.invalidateQueries({
            queryKey: getPixKeyControllerReadV1QueryKey(linkParams.weddingId),
          });
          const hasCurrent = Boolean(pixKey.data?.current);
          // Na janela da troca do e-mail (Conta RN04), o texto é o da data do Cancelar, sem
          // "até lá, o site usa a chave atual" quando não há chave atual (Pena W1).
          const message =
            confirmed.status === 'pending_activation' && pending?.cause === 'email_change'
              ? confirmed.activeFrom
                ? t(
                    hasCurrent
                      ? 'pixKey.emailChange.text.couple'
                      : 'pixKey.emailChange.text.coupleFirst',
                    {
                      dateTime: dayMonthTimeIn({
                        at: confirmed.activeFrom,
                        timezone,
                        now: new Date(),
                      }),
                    },
                  )
                : t('pixKey.emailChange.noDate.couple')
              : confirmed.status === 'pending_activation'
                ? t('pixKey.confirmLink.changeDone', {
                    date: dayMonthTimeIn({
                      at: confirmed.activeFrom,
                      timezone,
                      now: new Date(),
                    }),
                  })
                : requestKind === 'holder'
                  ? t('pixKey.confirmLink.holderDone')
                  : t('pixKey.confirmLink.firstDone');
          showToast({ tone: 'success', message });
          void goToPixKeyScreen();
        },
        onError: (error) => {
          if (handleFrozen(error)) return;
          const code = apiErrorCode({ error });
          if (
            code === 'PIX_KEY_LINK_EXPIRED' ||
            (error instanceof ApiError && error.status === 410)
          ) {
            setFailure({ kind: 'expired' });
            return;
          }
          if (
            code === 'PIX_KEY_NOT_FOUND' ||
            code === 'WEDDING_NOT_FOUND' ||
            code === 'ACTION_NOT_ALLOWED' ||
            (error instanceof ApiError && error.status === 404)
          ) {
            setFailure({ kind: 'notFound' });
            return;
          }
          if (code === 'RECENT_ACCESS_CHANGE' && error instanceof ApiError) {
            const body = error.body as { availableAt?: unknown } | undefined;
            if (typeof body?.availableAt === 'string') {
              setFailure({
                kind: 'recentAccessChange',
                availableAt: body.availableAt,
                requestKind,
              });
              return;
            }
          }
          setFailure({ kind: 'inline', message: errorMessage(error) });
        },
      },
    );
  }

  const goToButton = (
    <Button size="lg" onClick={() => void goToPixKeyScreen()}>
      {t('pixKey.confirmLink.goTo')}
    </Button>
  );
  // O quadro das telas de Acesso: o título é o h1 da página, e o botão tem 48 px.
  const notFound = (
    <div className="kore-pix-key__link-card">
      <h1 className="kore-pix-key__link-title">{t('pixKey.confirmLink.notFound.title')}</h1>
      <p className="kore-pix-key__value">{t('pixKey.confirmLink.notFound.text')}</p>
      {goToButton}
    </div>
  );

  let content: React.ReactNode;

  if (sessionExpired || me.isLoading) {
    content = (
      <div className="kore-pix-key__loading">
        <Spinner label={t('pixKey.loading')} />
      </div>
    );
  } else if (me.isError) {
    content = <LoadErrorNotice onRetry={() => void me.refetch()} />;
  } else if (!linkParams) {
    content = notFound;
  } else if (pixKey.isLoading) {
    content = (
      <div className="kore-pix-key__loading">
        <Spinner label={t('pixKey.loading')} />
      </div>
    );
  } else if (pixKey.isError) {
    const readCode = apiErrorCode({ error: pixKey.error });
    const isNotFound =
      readCode === 'WEDDING_NOT_FOUND' ||
      readCode === 'ACTION_NOT_ALLOWED' ||
      (pixKey.error instanceof ApiError &&
        (pixKey.error.status === 404 || pixKey.error.status === 403));
    content = isNotFound ? notFound : <LoadErrorNotice onRetry={() => void pixKey.refetch()} />;
  } else if (failure?.kind === 'expired') {
    content = (
      <div className="kore-pix-key__link-card">
        <h1 className="kore-pix-key__link-title">{t('pixKey.confirmLink.expired')}</h1>
        {goToButton}
      </div>
    );
  } else if (failure?.kind === 'notFound') {
    content = notFound;
  } else if (failure?.kind === 'recentAccessChange') {
    content = (
      <div className="kore-pix-key__link-card">
        <h1 className="kore-pix-key__link-title">
          {t(`pixKey.confirmLink.title.${failure.requestKind}`)}
        </h1>
        <Alert tone="warning" title={t(`pixKey.recentAccessChange.${failure.requestKind}.title`)}>
          {t(`pixKey.recentAccessChange.${failure.requestKind}.text`, {
            date: dayMonthTimeIn({ at: failure.availableAt, timezone, now: new Date() }),
          })}
        </Alert>
        {goToButton}
      </div>
    );
  } else {
    // Só o pedido de quem abre o link, ainda esperando o link, vai à prévia; o da outra pessoa
    // e o que já vale ou está em carência levam o título e o botão genéricos (396(8)), e o
    // `POST` diz o que o link é (a sugestão do Crivo no W2).
    const requested = pixKey.data?.pending;
    const pending =
      requested?.status === 'pending_confirmation' && requested.requestedBy.isMe ? requested : null;
    const kind = pending?.kind ?? 'first';

    content = (
      <div className="kore-pix-key__link-card">
        <h1 className="kore-pix-key__link-title">{t(`pixKey.confirmLink.title.${kind}`)}</h1>

        {pending && (
          <div className="kore-pix-key__link-preview">
            {pending.kind === 'holder' ? (
              <p className="kore-pix-key__value">
                {t('pixKey.pending.holderNew', {
                  holder: pending.holderName,
                  city: pending.city,
                })}
              </p>
            ) : (
              <>
                <p className="kore-pix-key__value">{pending.keyMasked}</p>
                <p className="kore-pix-key__hint">
                  {t(`pixKey.fields.types.${pending.keyType}`)} · {pending.holderName} ·{' '}
                  {pending.city}
                </p>
              </>
            )}
          </div>
        )}

        {failure?.kind === 'inline' && <Alert tone="danger">{failure.message}</Alert>}

        <Button
          size="lg"
          disabled={confirmMutation.isPending}
          aria-busy={confirmMutation.isPending || undefined}
          onClick={() => handleConfirm(pending)}
          {...freeze.props({ id: 'kore-couple-pix-confirm-frozen' })}
        >
          {t(`pixKey.confirmLink.button.${kind}`)}
        </Button>
        <ActionReason action={freeze} id="kore-couple-pix-confirm-frozen" />
      </div>
    );
  }

  return (
    <AccessLayout showLegal={false} pitch="none">
      {content}
    </AccessLayout>
  );
}
