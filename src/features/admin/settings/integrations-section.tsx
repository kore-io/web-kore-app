import { Badge, Button } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAdminSettingsControllerReadV1QueryKey,
  useAdminSettingsControllerTestIntegrationV1,
} from '../../../shared/api/generated/admin/admin';
import type {
  AdminSettingsResponse,
  IntegrationStatusResponse,
  IntegrationStatusResponseStatus,
} from '../../../shared/api/generated/model';
import { Panel } from '../../../shared/components/panel';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { testMoment } from './integration-texts';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const TONES: Record<IntegrationStatusResponseStatus, 'success' | 'danger' | 'neutral'> = {
  connected: 'success',
  failed: 'danger',
  not_tested: 'neutral',
  not_configured: 'neutral',
};

/**
 * As Integrações (Backoffice - cobrança RN10; Voz, Backoffice, páginas 21 e 22; decisões 267,
 * 274(2), 318(5) e 425(8) a (10)): o estado de cada uma e o Testar conexão. As credenciais não
 * chegam à tela.
 */
export function IntegrationsSection({
  integrations,
}: {
  integrations: IntegrationStatusResponse[];
}) {
  const { t } = useTranslation('admin');
  return (
    <Panel title={t('settings.integrations.title')} gap="md">
      <ul className="kore-admin-settings__integrations">
        {integrations.map((integration) => (
          <Integration key={integration.name} integration={integration} />
        ))}
      </ul>
      <p className="kore-admin-settings__meta">{t('settings.integrations.help')}</p>
    </Panel>
  );
}

function Integration({ integration }: { integration: IntegrationStatusResponse }) {
  const { t } = useTranslation('admin');
  const queryClient = useQueryClient();
  const showError = useGenericErrorToast();
  const nameId = useId();
  const reasonId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const { name, status, testedAt, local } = integration;
  const configured = status !== 'not_configured';

  const test = useOneRequest(
    useAdminSettingsControllerTestIntegrationV1({
      mutation: {
        onSuccess: (result) => {
          queryClient.setQueryData<AdminSettingsResponse>(
            getAdminSettingsControllerReadV1QueryKey(),
            (old) =>
              old && {
                ...old,
                integrations: old.integrations.map((item) =>
                  item.name === name ? { ...item, ...result } : item,
                ),
              },
          );
        },
        onError: () => {
          showError();
          void queryClient.invalidateQueries({
            queryKey: getAdminSettingsControllerReadV1QueryKey(),
          });
        },
      },
    }),
  );

  // O botão desabilitado durante o teste perde o foco: ele volta quando o teste acaba.
  useEffect(() => {
    if (test.isPending || !pressed.current) return;
    pressed.current = false;
    if (document.activeElement === document.body) button.current?.focus();
  }, [test.isPending]);

  const moment = testedAt ? testMoment({ at: testedAt, now: new Date() }) : null;
  const badge =
    status === 'connected' && local
      ? t('settings.integrations.status.local')
      : t(`settings.integrations.status.${status}`);

  return (
    <li className="kore-admin-settings__integration">
      <div className="kore-admin-settings__integration-info">
        <div className="kore-admin-settings__integration-head">
          <h3 id={nameId} className="kore-admin-settings__integration-name">
            {t(`settings.integrations.names.${name}`)}
          </h3>
          <Badge tone={TONES[status]}>{badge}</Badge>
        </div>
        {/* O resultado do teste é anunciado: o selo e a linha mudam sem aviso à parte. */}
        <p className="kore-admin-settings__meta" aria-live="polite">
          {moment && status === 'connected' && t('settings.integrations.testedAt', moment)}
          {moment &&
            status === 'failed' &&
            t(`settings.integrations.${moment.today ? 'failedToday' : 'failedOn'}`, moment)}
        </p>
      </div>
      <div className="kore-admin-settings__integration-action">
        <Button
          ref={button}
          variant="secondary"
          className="kore-admin-settings__test"
          disabled={!configured || test.isPending}
          aria-busy={test.isPending || undefined}
          aria-describedby={configured ? nameId : `${nameId} ${reasonId}`}
          onClick={() => {
            pressed.current = true;
            test.mutate({ name });
          }}
        >
          {test.isPending ? t('settings.integrations.testing') : t('settings.integrations.test')}
        </Button>
        {!configured && (
          <p id={reasonId} className="kore-admin-settings__meta">
            {t('settings.integrations.unavailable')}
          </p>
        )}
      </div>
    </li>
  );
}
