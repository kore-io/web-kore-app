import { Alert, Button } from '@kore-io/design';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { areaPaths, COUPLE_AREA } from '../../../app/area';
import { paths } from '../../../app/paths';
import { usePixKeyCancellationsControllerCancelV1 } from '../../../shared/api/generated/gifts/gifts';
import { meControllerMeV1 } from '../../../shared/api/generated/me/me';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { AccessLayout } from '../../access/components/access-layout';
import { rememberReauthReturn } from '../../access/reauth';
import { SignOutAllDevicesDialog } from './couple-pix-key-dialogs';
import {
  parseCancelLinkFragment,
  scrubCurrentUrlFragment,
  type PixKeyCancelLinkParams,
} from './pix-key-link-fragment';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const COUPLE_SETTINGS_ACCESS = areaPaths(COUPLE_AREA.base).settingsAccess;

type CancelLinkState = 'idle' | 'done' | 'invalid';

/**
 * Página pública de cancelamento da chave Pix pelo e-mail, sem login
 * (`/cancelar-troca-pix#t=…` e `#t=…&p=cadastro`; G1 RN10; decisões 381(11), 382(3) e 383(1)):
 * - Nunca lê dados do casamento; o GET só exibe o botão, e o clique dispara `POST /v1/pix-key-cancellations`;
 * - Limpa o `#fragmento` da URL imediatamente;
 * - Após cancelar, exibe o destaque "Se não foi você, saia de todos os aparelhos." (Login RN09):
 *   se houver sessão, abre a confirmação; sem sessão, leva ao Entrar e, depois dele, a
 *   Configurações › Acesso.
 */
export function CancelPixKeyLinkPage() {
  const { t } = useTranslation('gifts');
  const location = useLocation();
  const navigate = useNavigate();
  const cancelMutation = useOneRequest(usePixKeyCancellationsControllerCancelV1());

  const [params] = useState<PixKeyCancelLinkParams>(() => {
    const hash = location.hash || (typeof window !== 'undefined' ? window.location.hash : '');
    return parseCancelLinkFragment({ hash });
  });

  const [state, setState] = useState<CancelLinkState>(() => (params.token ? 'idle' : 'invalid'));
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(false);
  const [signOutAllOpen, setSignOutAllOpen] = useState(false);

  // Limpa o `#fragmento` da barra de endereços assim que a página abre.
  useEffect(() => {
    scrubCurrentUrlFragment();
    if (location.hash) {
      void navigate(
        { pathname: location.pathname, search: location.search, hash: '' },
        { replace: true },
      );
    }
  }, [location.hash, location.pathname, location.search, navigate]);

  const variant = params.mode;

  function handleCancel() {
    if (!params.token) {
      setState('invalid');
      return;
    }
    setInlineError(null);
    cancelMutation.mutate(
      { data: { token: params.token } },
      {
        onSuccess: () => {
          setState('done');
        },
        onError: (error) => {
          const code = apiErrorCode({ error });
          if (code === 'PIX_KEY_NOT_FOUND' || (error instanceof ApiError && error.status === 404)) {
            setState('invalid');
            return;
          }
          if (code === 'RATE_LIMITED' || (error instanceof ApiError && error.status === 429)) {
            setInlineError(t('pixKey.cancelLink.rateLimited'));
            return;
          }
          setInlineError(t('pixKey.cancelLink.networkError'));
        },
      },
    );
  }

  async function handleSignOutAllClick() {
    setCheckingSession(true);
    try {
      await meControllerMeV1();
      setSignOutAllOpen(true);
    } catch {
      // A sessão nova nasce sem perfil ativo, e a área do casal mandaria à Seleção de perfil:
      // a marca da reentrada ativa o casal e leva a Configurações › Acesso (RN10; 396(3)).
      rememberReauthReturn({ path: COUPLE_SETTINGS_ACCESS, profile: 'couple' });
      void navigate(`${paths.signIn}?next=${encodeURIComponent(COUPLE_SETTINGS_ACCESS)}`);
    } finally {
      setCheckingSession(false);
    }
  }

  return (
    <AccessLayout showLegal={false} pitch="none">
      <div className="kore-pix-key__link-card">
        {state === 'done' && (
          <>
            <h1 className="kore-pix-key__link-title">
              {t(`pixKey.cancelLink.${variant}.doneTitle`)}
            </h1>
            <p className="kore-pix-key__value">{t(`pixKey.cancelLink.${variant}.doneText`)}</p>
            <Alert tone="warning" title={t('pixKey.afterCancel.text')}>
              <div className="kore-pix-key__after-cancel-action">
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={checkingSession}
                  aria-busy={checkingSession || undefined}
                  onClick={() => void handleSignOutAllClick()}
                >
                  {t('pixKey.afterCancel.action')}
                </Button>
              </div>
            </Alert>
          </>
        )}

        {state === 'invalid' && (
          <>
            <h1 className="kore-pix-key__link-title">{t(`pixKey.cancelLink.${variant}.title`)}</h1>
            <Alert tone="danger">{t(`pixKey.cancelLink.${variant}.invalid`)}</Alert>
          </>
        )}

        {state === 'idle' && (
          <>
            <h1 className="kore-pix-key__link-title">{t(`pixKey.cancelLink.${variant}.title`)}</h1>
            <p className="kore-pix-key__value">{t(`pixKey.cancelLink.${variant}.text`)}</p>
            {inlineError && <Alert tone="danger">{inlineError}</Alert>}
            <Button
              size="lg"
              variant="destructive"
              disabled={cancelMutation.isPending}
              aria-busy={cancelMutation.isPending || undefined}
              onClick={handleCancel}
            >
              {t(`pixKey.cancelLink.${variant}.button`)}
            </Button>
          </>
        )}
      </div>

      <SignOutAllDevicesDialog open={signOutAllOpen} onOpenChange={setSignOutAllOpen} />
    </AccessLayout>
  );
}
