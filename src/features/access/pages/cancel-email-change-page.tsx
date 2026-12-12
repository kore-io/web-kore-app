import { Alert, Button } from '@kore-io/design';
import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import { useEmailChangeCancellationsControllerCancelV1 } from '../../../shared/api/generated/me/me';
import type { EmailChangeCanceledResponse } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { scrubCurrentUrlFragment } from '../../gifts/pix-key/pix-key-link-fragment';
import { AccessLayout } from '../components/access-layout';

const PRIVACY_EMAIL = 'privacidade@kore.com.br';

type View =
  | { kind: 'idle' }
  | { kind: 'done'; result: EmailChangeCanceledResponse }
  | { kind: 'expired' }
  | { kind: 'used' }
  | { kind: 'unavailable' };

/** `#t=<token>` do link do e-mail antigo (Conta RN03); nunca vai para `?`. */
function tokenFromHash({ hash }: { hash: string }): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  return new URLSearchParams(raw).get('t')?.trim() || null;
}

/**
 * Cancelar a troca do e-mail pelo link do e-mail antigo, sem login (`/cancelar-troca-email#t=…`;
 * Conta RN03; Pena W1): o GET só mostra o botão e o clique manda o `POST
 * /v1/email-change-cancellations`. O token sai da barra de endereços ao abrir. Os dois 409
 * são decididos pelo `error`, não pelo status: `EMAIL_CHANGE_LINK_USED` (já foi usado) e
 * `EMAIL_CHANGE_CANCEL_UNAVAILABLE` (o e-mail antigo está em uso em outra conta: sem
 * "tentar de novo", o link segue valendo até o fim do prazo).
 */
export function CancelEmailChangePage() {
  const { t } = useTranslation('account');
  const location = useLocation();
  const navigate = useNavigate();
  const cancel = useOneRequest(useEmailChangeCancellationsControllerCancelV1());
  const [token] = useState(() => tokenFromHash({ hash: location.hash || window.location.hash }));
  const [view, setView] = useState<View>(() => (token ? { kind: 'idle' } : { kind: 'expired' }));
  const [inlineError, setInlineError] = useState<string>();

  useEffect(() => {
    scrubCurrentUrlFragment();
    if (location.hash) {
      void navigate(
        { pathname: location.pathname, search: location.search, hash: '' },
        { replace: true },
      );
    }
  }, [location.hash, location.pathname, location.search, navigate]);

  function handleCancel() {
    if (!token) return;
    setInlineError(undefined);
    cancel.mutate(
      { data: { token } },
      {
        onSuccess: (result) => setView({ kind: 'done', result }),
        onError: (error) => {
          const code = apiErrorCode({ error });
          const status = error instanceof ApiError ? error.status : undefined;
          if (code === 'EMAIL_CHANGE_LINK_EXPIRED' || status === 410) {
            setView({ kind: 'expired' });
          } else if (code === 'EMAIL_CHANGE_LINK_USED') {
            setView({ kind: 'used' });
          } else if (code === 'EMAIL_CHANGE_CANCEL_UNAVAILABLE') {
            setView({ kind: 'unavailable' });
          } else if (status === 429) {
            setInlineError(t('cancelEmailChange.rateLimited'));
          } else {
            setInlineError(t('cancelEmailChange.network'));
          }
        },
      },
    );
  }

  const signInLink = (
    <Button asChild size="lg" className="kore-account__submit">
      <Link to={paths.signIn}>{t('cancelEmailChange.done.signIn')}</Link>
    </Button>
  );

  return (
    <AccessLayout showLegal={false} pitch="none">
      <div className="kore-account">
        {view.kind === 'idle' && (
          <>
            <h1 className="kore-account__title">{t('cancelEmailChange.title')}</h1>
            <p className="kore-account__text">{t('cancelEmailChange.description')}</p>
            {inlineError && (
              <Alert tone="danger" role="alert">
                {inlineError}
              </Alert>
            )}
            <Button
              size="lg"
              className="kore-account__submit"
              disabled={cancel.isPending}
              aria-busy={cancel.isPending || undefined}
              onClick={handleCancel}
            >
              {t('cancelEmailChange.submit')}
            </Button>
          </>
        )}
        {view.kind === 'done' && (
          <>
            <h1 className="kore-account__title">{t('cancelEmailChange.done.title')}</h1>
            <p className="kore-account__text">{t('cancelEmailChange.done.description')}</p>
            {view.result.deletionCanceled && (
              <p className="kore-account__text">{t('cancelEmailChange.done.deletionCanceled')}</p>
            )}
            {view.result.pixKeyCanceled && (
              <p className="kore-account__text">{t('cancelEmailChange.done.pixKeyCanceled')}</p>
            )}
            <Alert tone="warning">{t('cancelEmailChange.done.security')}</Alert>
            {signInLink}
          </>
        )}
        {view.kind === 'expired' && (
          <>
            <h1 className="kore-account__title">{t('cancelEmailChange.expired.title')}</h1>
            <Alert tone="danger">{t('cancelEmailChange.expired.description')}</Alert>
          </>
        )}
        {view.kind === 'used' && (
          <>
            <h1 className="kore-account__title">{t('cancelEmailChange.used.title')}</h1>
            <p className="kore-account__text">{t('cancelEmailChange.used.description')}</p>
            {signInLink}
          </>
        )}
        {view.kind === 'unavailable' && (
          <>
            <h1 className="kore-account__title">{t('cancelEmailChange.unavailable.title')}</h1>
            <Alert tone="danger">
              <Trans
                t={t}
                i18nKey="cancelEmailChange.unavailable.description"
                components={{ privacy: <a href={`mailto:${PRIVACY_EMAIL}`} /> }}
              />
            </Alert>
          </>
        )}
      </div>
    </AccessLayout>
  );
}
