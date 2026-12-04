import { PageHeader, Select, Spinner, Switch, Tab, Tabs, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type {
  PreferenceResponseEmail,
  PreferencesResponse,
  SavePreferenceBodyEmail,
  SavePreferenceBodyType,
} from '../../../shared/api/generated/model';
import {
  getNotificationsControllerGetPreferencesV1QueryKey,
  notificationsControllerSavePreferenceV1,
  useNotificationsControllerGetPreferencesV1,
} from '../../../shared/api/generated/notifications/notifications';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useActiveWedding } from '../../guests/hooks/use-active-wedding';
import { disablePush, enablePush, pushAvailability, type PushAvailability } from '../push';
import { useAreaPaths } from '../../../app/area';

/** Os avisos do casamento com o e-mail à escolha. */
type EmailType = Extract<SavePreferenceBodyType, 'rsvp' | 'gift'>;

const EMAIL_OPTIONS: SavePreferenceBodyEmail[] = ['immediate', 'daily', 'off'];

/**
 * Configurações › Notificações (/app/configuracoes/notificacoes; Central RN07; decisão 221;
 * Penpot 27): por pessoa e por casamento, as linhas Respostas do convite e Presentes
 * informados (só das pessoas donas) com o E-mail (Na
 * hora · Resumo diário às 20h · Desligado, padrão o resumo). Cada mudança grava na hora,
 * sem botão Salvar, com o Toast "Preferências salvas.". A central sempre recebe tudo. O
 * Push vale para este aparelho (Notificações e push RN07): ligar pede a permissão e assina;
 * desligar apaga a assinatura deste aparelho. Na F5, das abas só existe Notificações.
 */
export function NotificationSettingsPage() {
  const { weddingId } = useActiveWedding();
  if (!weddingId) return null;
  return <NotificationSettings weddingId={weddingId} />;
}

function NotificationSettings({ weddingId }: { weddingId: string }) {
  const area = useAreaPaths();
  const { t } = useTranslation('notifications');
  const { t: tAccess } = useTranslation('access');
  const { t: tBilling } = useTranslation('billing');
  const { t: tPlanner } = useTranslation('planner');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const emailId = useId();
  const giftEmailId = useId();
  const { data: me } = useMeControllerMeV1();
  const params = { weddingId };
  const preferences = useNotificationsControllerGetPreferencesV1(params);
  const rsvp = preferences.data?.items.find((item) => item.type === 'rsvp');
  // Presentes informados, só para quem recebe (as pessoas donas; Presentes informados RN11).
  const gift = preferences.data?.items.find((item) => item.type === 'gift');
  // Os avisos de cobrança, só para quem os recebe (o casal; decisão 236).
  const billing = preferences.data?.items.find((item) => item.type === 'billing');
  const queryKey = getNotificationsControllerGetPreferencesV1QueryKey(params);
  const [availability, setAvailability] = useState<PushAvailability>(() => pushAvailability());
  const [pushBusy, setPushBusy] = useState(false);
  const failed = () =>
    showToast({
      tone: 'danger',
      message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
    });

  async function togglePush({ on, vapidPublicKey }: { on: boolean; vapidPublicKey: string }) {
    setPushBusy(true);
    try {
      if (on) {
        const result = await enablePush({ vapidPublicKey });
        // Não aceitou: o switch fica desligado, com o aviso do navegador.
        if (result === 'denied') {
          setAvailability('denied');
          return;
        }
      } else {
        await disablePush();
      }
      await queryClient.invalidateQueries({ queryKey });
      showToast({ tone: 'success', message: t('settings.saved') });
    } catch {
      failed();
    } finally {
      setPushBusy(false);
    }
  }

  async function saveEmail({ type, email }: { type: EmailType; email: SavePreferenceBodyEmail }) {
    const before = queryClient.getQueryData<PreferencesResponse>(queryKey);
    // Na hora, na tela; se a gravação falhar, volta ao que estava.
    queryClient.setQueryData<PreferencesResponse>(
      queryKey,
      (current) =>
        current && {
          ...current,
          items: current.items.map((item) => (item.type === type ? { ...item, email } : item)),
        },
    );
    try {
      await notificationsControllerSavePreferenceV1({ weddingId, type, email });
      showToast({ tone: 'success', message: t('settings.saved') });
    } catch {
      queryClient.setQueryData(queryKey, before);
      failed();
    }
  }

  const description = me ? [me.user.name, me.user.email].filter(Boolean).join(' · ') : undefined;

  return (
    <div className="kore-settings">
      <PageHeader title={t('settings.title')} description={description} />
      <Tabs aria-label={t('settings.tabs')}>
        <Tab asChild current>
          <Link to={area.settingsNotifications}>{t('settings.tab')}</Link>
        </Tab>
        {/* Configurações › Casamento (Retenção RN05; A11; E14). */}
        <Tab asChild>
          <Link to={area.settingsWedding}>{tBilling('weddingSettings.tab')}</Link>
        </Tab>
        {/* Configurações › Acesso (G1 RN10; decisão 396(3)). */}
        <Tab asChild>
          <Link to={area.settingsAccess}>{tPlanner('settings.access')}</Link>
        </Tab>
      </Tabs>
      {preferences.isError ? (
        <LoadErrorNotice onRetry={() => void preferences.refetch()} />
      ) : !rsvp ? (
        <div className="kore-settings__loading">
          <Spinner label={t('settings.tab')} />
        </div>
      ) : (
        <section className="kore-settings__panel" aria-labelledby="kore-settings-section">
          <h2 id="kore-settings-section" className="kore-settings__section">
            {t('settings.section')}
          </h2>
          <p className="kore-settings__subtitle">{t('settings.subtitle')}</p>
          <EmailRow
            id={emailId}
            label={t('settings.rsvp')}
            email={rsvp.email}
            onChange={(email) => void saveEmail({ type: 'rsvp', email })}
          />
          {gift && (
            <EmailRow
              id={giftEmailId}
              label={t('settings.gift')}
              email={gift.email}
              onChange={(email) => void saveEmail({ type: 'gift', email })}
            />
          )}
          {billing && (
            // Cobrança e pagamentos (236(3)): o e-mail fixo, sem seletor, "Sempre".
            <div className="kore-settings__row">
              <p className="kore-settings__type">{t('settings.billing')}</p>
              <div className="kore-settings__field">
                <span className="kore-settings__label">{t('settings.email')}</span>
                <span className="kore-settings__fixed">{t('settings.always')}</span>
              </div>
            </div>
          )}
          <PushRow
            push={preferences.data?.push}
            availability={availability}
            busy={pushBusy}
            onToggle={(on, vapidPublicKey) => void togglePush({ on, vapidPublicKey })}
          />
          <p className="kore-settings__note">{t('settings.note')}</p>
          {billing && <p className="kore-settings__note">{t('settings.billingNote')}</p>}
        </section>
      )}
    </div>
  );
}

/** Um aviso com o seletor do E-mail (Central RN07). */
function EmailRow({
  id,
  label,
  email,
  onChange,
}: {
  id: string;
  label: string;
  email: PreferenceResponseEmail;
  onChange: (email: SavePreferenceBodyEmail) => void;
}) {
  const { t } = useTranslation('notifications');
  const typeId = `${id}-type`;
  return (
    <div className="kore-settings__row">
      <p id={typeId} className="kore-settings__type">
        {label}
      </p>
      <div className="kore-settings__field">
        <label htmlFor={id} className="kore-settings__label">
          {t('settings.email')}
        </label>
        <Select
          id={id}
          value={email}
          // Com mais de uma linha "E-mail", o leitor de tela ouve de qual aviso é.
          aria-describedby={typeId}
          onChange={(event) => onChange(event.target.value as SavePreferenceBodyEmail)}
        >
          {EMAIL_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {t(`settings.emailOptions.${option}`)}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

/**
 * A linha do Push (Penpot 27): o switch vale para este aparelho. Sem o app instalado (ou
 * sem push no navegador), desabilitado com "Para receber push, instale o Kore no seu
 * celular."; bloqueado no navegador, com o aviso de liberar; sem a chave VAPID no ambiente,
 * só desabilitado.
 */
function PushRow({
  push,
  availability,
  busy,
  onToggle,
}: {
  push: PreferencesResponse['push'] | undefined;
  availability: PushAvailability;
  busy: boolean;
  onToggle: (on: boolean, vapidPublicKey: string) => void;
}) {
  const { t } = useTranslation('notifications');
  const vapidPublicKey = push?.vapidPublicKey ?? null;
  const reason =
    availability === 'install'
      ? t('settings.pushInstall')
      : availability === 'denied'
        ? t('settings.pushDenied')
        : null;
  return (
    <div className="kore-settings__push">
      <Switch
        checked={availability === 'ready' && push?.subscribed === true}
        disabled={busy || availability !== 'ready' || vapidPublicKey === null}
        {...(reason && { 'aria-describedby': 'kore-settings-push-reason' })}
        onChange={(event) => {
          if (vapidPublicKey) onToggle(event.target.checked, vapidPublicKey);
        }}
      >
        {t('settings.push')}
      </Switch>
      {reason && (
        <p id="kore-settings-push-reason" className="kore-settings__push-reason">
          {reason}
        </p>
      )}
    </div>
  );
}
