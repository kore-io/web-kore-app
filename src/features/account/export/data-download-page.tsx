import { Alert, Button, useToast } from '@kore-io/design';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import { downloadFile } from '../../../shared/api/download-file';
import {
  getMeDataExportControllerDownloadV1Url,
  useMeControllerMeV1,
} from '../../../shared/api/generated/me/me';
import { ApiError } from '../../../shared/api/http-client';
import { LoadError } from '../../../shared/components/load-error';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { AccessLayout } from '../../access/components/access-layout';
import { useSignOut } from '../../access/hooks/use-sign-out';
import { scrubCurrentUrlFragment } from '../../gifts/pix-key/pix-key-link-fragment';
import {
  clearDataExportToken,
  dataExportTokenFromHash,
  saveDataExportToken,
  storedDataExportToken,
} from './data-export-token';

const signInHere = `${paths.signIn}?next=${encodeURIComponent(paths.myData)}`;

/** O link não vale para quem está aqui (conta errada, trocado por um novo) ou venceu. */
type View = 'idle' | 'notFound' | 'expired';

/**
 * Baixar os dados pelo link do e-mail (`/meus-dados#t=…`; Conta RN21; Pena W6). Sem sessão, vai
 * ao Entrar e volta; com sessão, o clique manda o token e o arquivo JSON é baixado.
 */
export function DataDownloadPage() {
  const { t } = useTranslation('account');
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const me = useMeControllerMeV1();
  const signOut = useSignOut({ to: signInHere });
  const lock = useRequestLock();
  const [token, setToken] = useState(() => {
    const fromLink = dataExportTokenFromHash({ hash: location.hash || window.location.hash });
    if (fromLink) saveDataExportToken(fromLink);
    return fromLink ?? storedDataExportToken();
  });
  const [view, setView] = useState<View>(token ? 'idle' : 'notFound');
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Outro link colado nesta mesma aba: vale o novo, do começo.
  const pasted = dataExportTokenFromHash({ hash: location.hash });
  if (pasted && pasted !== token) {
    setToken(pasted);
    setView('idle');
    setFailed(false);
  }

  useEffect(() => {
    const fromLink = dataExportTokenFromHash({ hash: location.hash });
    if (fromLink) saveDataExportToken(fromLink);
    scrubCurrentUrlFragment();
    if (location.hash) {
      void navigate(
        { pathname: location.pathname, search: location.search, hash: '' },
        { replace: true },
      );
    }
  }, [location.hash, location.pathname, location.search, navigate]);

  if (me.error instanceof ApiError && me.error.status === 401) {
    return <Navigate to={signInHere} replace />;
  }

  function download() {
    if (!token) return;
    void lock.hold(async () => {
      setFailed(false);
      setDownloading(true);
      try {
        await downloadFile({
          path: getMeDataExportControllerDownloadV1Url(),
          init: {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
          },
        });
        showToast({ tone: 'success', message: t('download.done') });
      } catch (error) {
        const status = error instanceof ApiError ? error.status : undefined;
        if (status === 410) {
          clearDataExportToken();
          setView('expired');
        } else if (status === 404 || status === 400) {
          setView('notFound');
        } else if (status === 401) {
          void navigate(signInHere);
        } else {
          setFailed(true);
        }
      } finally {
        setDownloading(false);
      }
    });
  }

  return (
    <AccessLayout showLegal={false} pitch="none">
      {me.isError ? (
        <LoadError onRetry={() => void me.refetch()} />
      ) : me.data ? (
        <div className="kore-account">
          {view === 'idle' && (
            <>
              <h1 className="kore-account__title">{t('download.title')}</h1>
              <p className="kore-account__text">{t('download.description')}</p>
              {failed && (
                <Alert tone="danger" role="alert">
                  {t('download.network')}
                </Alert>
              )}
              <Button
                size="lg"
                className="kore-account__submit"
                disabled={downloading}
                aria-busy={downloading || undefined}
                onClick={download}
              >
                {t('download.button')}
              </Button>
            </>
          )}
          {view === 'expired' && (
            <>
              <h1 className="kore-account__title">{t('download.expired.title')}</h1>
              <p className="kore-account__text" role="alert">
                {t('download.expired.description')}
              </p>
              <Button asChild size="lg" className="kore-account__submit">
                <Link to={paths.account}>{t('download.expired.account')}</Link>
              </Button>
            </>
          )}
          {view === 'notFound' && (
            <>
              <h1 className="kore-account__title">{t('download.notFound.title')}</h1>
              <p className="kore-account__text" role="alert">
                {t('download.notFound.description')}
              </p>
              <Button size="lg" className="kore-account__submit" onClick={signOut}>
                {t('download.notFound.otherAccount')}
              </Button>
            </>
          )}
        </div>
      ) : null}
    </AccessLayout>
  );
}
