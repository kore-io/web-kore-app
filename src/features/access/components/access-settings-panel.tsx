import { Badge, Button, Dialog } from '@kore-io/design';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import {
  MeIdentityResponseProvider,
  type MeIdentityResponse,
} from '../../../shared/api/generated/model';
import { DeletionSection } from '../../account/deletion/deletion-section';
import { EmailChangeSection } from '../../account/email-change-section';
import { ExportSection } from '../../account/export/export-section';
import { useSignOutEverywhere } from '../hooks/use-sign-out';

/** As formas de entrar, na ordem do Penpot 15. */
const PROVIDERS: readonly MeIdentityResponseProvider[] = [
  MeIdentityResponseProvider.google,
  MeIdentityResponseProvider.email,
];

/** As formas de entrar da conta, do `identities[]` do GET /v1/me (decisão 254(1)). */
function connectedProviders({ identities }: { identities: readonly MeIdentityResponse[] }) {
  const providers = new Set(identities.map((identity) => identity.provider));
  return PROVIDERS.filter((provider) => providers.has(provider));
}

/**
 * O corpo de Configurações › Acesso, das duas áreas (a da cerimonialista, Cadastro e perfil
 * RN11, Penpot 15; e a do casal, G1 RN10 e decisão 396(3)):
 * - **Formas de entrar**: Google e E-mail com código, com o selo "Conectado";
 * - **Sair de todos os aparelhos**, com a confirmação da Voz (Login RN09).
 * Os Aparelhos conectados ficam fora da F6 (decisão 254(1)).
 */
export function AccessSettingsPanel() {
  const { t } = useTranslation('access');
  const me = useMeControllerMeV1();
  const { signOutEverywhere, pending } = useSignOutEverywhere();
  const [confirming, setConfirming] = useState(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const providers = connectedProviders({ identities: me.data?.identities ?? [] });

  return (
    <div className="kore-access-settings">
      {providers.length > 0 && (
        <section className="kore-access-settings__section" aria-labelledby="kore-sign-in-methods">
          <h2 id="kore-sign-in-methods" className="kore-access-settings__title">
            {t('settings.signInMethods')}
          </h2>
          <ul className="kore-access-settings__list">
            {providers.map((provider) => (
              <li key={provider} className="kore-access-settings__item">
                <span className="kore-access-settings__provider">
                  {t(`settings.providers.${provider}`)}
                </span>
                <Badge tone="success">{t('settings.connected')}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
      {me.data && <EmailChangeSection user={me.data.user} />}
      {me.data && <ExportSection user={me.data.user} />}
      {me.data && <DeletionSection user={me.data.user} />}
      <Button
        ref={openButton}
        type="button"
        variant="secondary"
        className="kore-access-settings__sign-out"
        onClick={() => setConfirming(true)}
      >
        {t('settings.signOutAll')}
      </Button>
      <Dialog
        open={confirming}
        onOpenChange={(open) => setConfirming(open)}
        role="alertdialog"
        title={t('settings.signOutAllTitle')}
        description={t('settings.signOutAllDescription')}
        returnFocusRef={openButton}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              {t('settings.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={() => {
                // A confirmação fecha: no sucesso, a pessoa vai ao Entrar; na falha, o
                // aviso genérico aparece no Toast, fora do Dialog.
                setConfirming(false);
                signOutEverywhere();
              }}
            >
              {t('settings.signOutAllConfirm')}
            </Button>
          </>
        }
      />
    </div>
  );
}
