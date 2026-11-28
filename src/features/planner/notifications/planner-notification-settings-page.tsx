import { Alert, Select, Spinner, Switch, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  PreferencesResponse,
  SavePreferenceBodyEmail,
} from '../../../shared/api/generated/model';
import {
  getNotificationsControllerGetPreferencesV1QueryKey,
  notificationsControllerSavePreferenceV1,
  useNotificationsControllerGetPreferencesV1,
} from '../../../shared/api/generated/notifications/notifications';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import {
  disablePush,
  enablePush,
  pushAvailability,
  type PushAvailability,
} from '../../notifications/push';
import type { PlannerType } from './planner-notification-texts';

const EMAIL_OPTIONS: SavePreferenceBodyEmail[] = ['immediate', 'daily', 'off'];

type Reason = 'digest' | 'noPush' | 'centralOnly';

/** As linhas, na ordem da RN06: os 3 da F6, a Comissão e a Indicação alterada (F3). */
const SETTINGS_TYPES = [
  'rsvp',
  'wedding_published',
  'membership_removed',
  'commission',
  'referrer_reassigned',
] as const satisfies readonly PlannerType[];

/** Os tipos que escolhem o e-mail e têm o push deste aparelho (RN06; 342(7); 343(2)). */
type EditableType = 'rsvp' | 'commission';

/**
 * O e-mail de cada tipo editável quando a API ainda não tem a preferência: o Na hora das
 * respostas e o Resumo diário da Comissão (310(3)).
 */
const DEFAULT_EMAIL: Record<EditableType, SavePreferenceBodyEmail> = {
  rsvp: 'immediate',
  commission: 'daily',
};

/**
 * O que cada tipo fixo envia (RN06; decisões 274(4), 300(3) e 317(c)): mostra o que vale,
 * desabilitado com o motivo, e a frase "Escolha como você quer receber cada aviso." segue
 * verdadeira. A Indicação alterada é só da central, no molde da Colaboração encerrada.
 */
const FIXED: Record<
  Exclude<PlannerType, EditableType>,
  { email: SavePreferenceBodyEmail; emailReason: Reason; pushReason: Reason }
> = {
  wedding_published: { email: 'daily', emailReason: 'digest', pushReason: 'noPush' },
  membership_removed: { email: 'off', emailReason: 'centralOnly', pushReason: 'centralOnly' },
  referrer_reassigned: { email: 'off', emailReason: 'centralOnly', pushReason: 'centralOnly' },
};

function isEditable(type: PlannerType): type is EditableType {
  return type === 'rsvp' || type === 'commission';
}

/**
 * Configurações › Notificações da cerimonialista (/cerimonialista/configuracoes/notificacoes;
 * RN06; decisão 300; Penpot 15): as preferências gerais (sem `weddingId`), uma linha por
 * tipo com Central, E-mail e Push. A central sempre recebe (Switch ligado e desabilitado).
 * Cada mudança grava na hora, com o Toast "Preferências salvas.". No desktop é uma tabela;
 * no celular, um cartão por tipo.
 */
export function PlannerNotificationSettingsPage() {
  const { t } = useTranslation('planner');
  const { t: tNotifications } = useTranslation('notifications');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const preferences = useNotificationsControllerGetPreferencesV1();
  const queryKey = getNotificationsControllerGetPreferencesV1QueryKey();
  const rsvp = preferences.data?.items.find((item) => item.type === 'rsvp');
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
        if (result === 'denied') {
          setAvailability('denied');
          return;
        }
      } else {
        await disablePush();
      }
      await queryClient.invalidateQueries({ queryKey });
      showToast({ tone: 'success', message: tNotifications('settings.saved') });
    } catch {
      failed();
    } finally {
      setPushBusy(false);
    }
  }

  async function saveEmail({
    type,
    email,
  }: {
    type: EditableType;
    email: SavePreferenceBodyEmail;
  }) {
    const before = queryClient.getQueryData<PreferencesResponse>(queryKey);
    queryClient.setQueryData<PreferencesResponse>(
      queryKey,
      (current) =>
        current && {
          ...current,
          items: current.items.map((item) => (item.type === type ? { ...item, email } : item)),
        },
    );
    try {
      // Sem `weddingId`: a preferência geral, para todos os casamentos dela (RN06; a Comissão
      // liga a geral `commission`, 310(3)).
      await notificationsControllerSavePreferenceV1({ type, email });
      // A preferência que ainda não existia (a Comissão sem escolha) vem da leitura nova.
      if (!before?.items.some((item) => item.type === type)) {
        void queryClient.invalidateQueries({ queryKey });
      }
      showToast({ tone: 'success', message: tNotifications('settings.saved') });
    } catch {
      queryClient.setQueryData(queryKey, before);
      failed();
    }
  }

  if (preferences.isError) {
    return <LoadErrorNotice onRetry={() => void preferences.refetch()} />;
  }
  if (!preferences.data || !rsvp) {
    return (
      <div className="kore-settings__loading">
        <Spinner label={tNotifications('settings.tab')} />
      </div>
    );
  }
  const push = preferences.data.push;
  const vapidPublicKey = push.vapidPublicKey ?? null;

  return (
    <div className="kore-planner-prefs">
      <p className="kore-planner-prefs__subtitle">{tNotifications('settings.subtitle')}</p>
      <div className="kore-planner-prefs__table">
        <div className="kore-planner-prefs__head" aria-hidden="true">
          <span className="kore-planner-prefs__col" />
          <span className="kore-planner-prefs__col--switch">
            {t('notificationSettings.central')}
          </span>
          <span className="kore-planner-prefs__col--email">{t('notificationSettings.email')}</span>
          <span className="kore-planner-prefs__col--push">{t('notificationSettings.push')}</span>
        </div>
        {SETTINGS_TYPES.map((type) =>
          isEditable(type) ? (
            <PreferenceRow
              key={type}
              type={type}
              email={
                (preferences.data.items.find((item) => item.type === type)?.email as
                  SavePreferenceBodyEmail | undefined) ?? DEFAULT_EMAIL[type]
              }
              onEmail={(email) => void saveEmail({ type, email })}
              push={{
                checked: availability === 'ready' && push.subscribed === true,
                disabled: pushBusy || availability !== 'ready' || vapidPublicKey === null,
                reason: null,
                onChange: (on) => {
                  if (vapidPublicKey) void togglePush({ on, vapidPublicKey });
                },
              }}
            />
          ) : (
            <PreferenceRow
              key={type}
              type={type}
              email={FIXED[type].email}
              emailReason={t(`notificationSettings.reasons.${FIXED[type].emailReason}`)}
              push={{
                checked: false,
                disabled: true,
                reason: t(`notificationSettings.reasons.${FIXED[type].pushReason}`),
              }}
            />
          ),
        )}
      </div>
      {/* Sem push no navegador ou com ele bloqueando, o aviso embaixo (Penpot 15; 302(1)). */}
      {availability !== 'ready' && (
        <Alert tone="info">
          {tNotifications(
            availability === 'install' ? 'settings.pushInstall' : 'settings.pushDenied',
          )}
        </Alert>
      )}
    </div>
  );
}

/**
 * Uma linha (um cartão no celular): o tipo nomeia o grupo, e os rótulos Central, E-mail e
 * Push ficam visíveis no celular e só para o leitor de tela no desktop, onde o cabeçalho da
 * tabela os mostra. O motivo de cada controle desabilitado é a descrição dele; quando os
 * dois motivos são o mesmo, aparece uma vez só.
 */
function PreferenceRow({
  type,
  email,
  onEmail,
  emailReason,
  push,
}: {
  type: PlannerType;
  email: SavePreferenceBodyEmail;
  onEmail?: (email: SavePreferenceBodyEmail) => void;
  emailReason?: string;
  push: {
    checked: boolean;
    disabled: boolean;
    reason: string | null;
    onChange?: (on: boolean) => void;
  };
}) {
  const { t } = useTranslation('planner');
  const { t: tNotifications } = useTranslation('notifications');
  const id = useId();
  const typeName = t(`notifications.types.${type}`);
  // O nome de cada controle é "{tipo}, {canal}" (o cabeçalho da coluna só existe na tela).
  const prefix = (
    <>
      <span className="kore-planner-prefs__sr">{`${typeName},`}</span>{' '}
    </>
  );
  const centralId = `${id}-central`;
  const nameId = `${id}-name`;
  const emailId = `${id}-email`;
  const emailReasonId = `${id}-email-reason`;
  const pushReasonId = push.reason === emailReason ? emailReasonId : `${id}-push-reason`;
  return (
    <div className="kore-planner-prefs__row" role="group" aria-labelledby={nameId}>
      <p id={nameId} className="kore-planner-prefs__type">
        {typeName}
      </p>
      <div className="kore-planner-prefs__cell">
        <Switch
          checked
          disabled
          className="kore-planner-prefs__switch"
          aria-describedby={centralId}
        >
          {prefix}
          <span className="kore-planner-prefs__label">{t('notificationSettings.central')}</span>
        </Switch>
        {/* O motivo do Switch sempre ligado, só para o leitor de tela (decisão 302(1)). */}
        <p id={centralId} className="kore-planner-prefs__sr">
          {t('notificationSettings.centralAlways')}
        </p>
      </div>
      <div className="kore-planner-prefs__cell kore-planner-prefs__cell--email">
        <label htmlFor={emailId}>
          {prefix}
          <span className="kore-planner-prefs__label">{t('notificationSettings.email')}</span>
        </label>
        <div className="kore-planner-prefs__control">
          <Select
            id={emailId}
            value={email}
            disabled={!onEmail}
            {...(emailReason && { 'aria-describedby': emailReasonId })}
            onChange={(event) => onEmail?.(event.target.value as SavePreferenceBodyEmail)}
          >
            {EMAIL_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {tNotifications(`settings.emailOptions.${option}`)}
              </option>
            ))}
          </Select>
          {emailReason && (
            <p id={emailReasonId} className="kore-planner-prefs__reason">
              {emailReason}
            </p>
          )}
        </div>
      </div>
      <div className="kore-planner-prefs__cell kore-planner-prefs__cell--push">
        <div className="kore-planner-prefs__control">
          <Switch
            checked={push.checked}
            disabled={push.disabled}
            className="kore-planner-prefs__switch"
            {...(push.reason && { 'aria-describedby': pushReasonId })}
            onChange={(event) => push.onChange?.(event.target.checked)}
          >
            {prefix}
            <span className="kore-planner-prefs__label">{t('notificationSettings.push')}</span>
          </Switch>
          {push.reason && pushReasonId !== emailReasonId && (
            <p id={pushReasonId} className="kore-planner-prefs__reason">
              {push.reason}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
