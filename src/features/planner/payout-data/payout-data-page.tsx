import { useFrozenAction } from '../../account/freeze/use-account-freeze';
import { ActionReason } from '../../account/freeze/frozen-notice';
import { Alert, Badge, Button, PageHeader, Spinner } from '@kore-io/design';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type { PixKeyResponse } from '../../../shared/api/generated/model';
import { useMyReferrerControllerReferrerV1 } from '../../../shared/api/generated/planner/planner';
import { usePayoutDataControllerListPixKeysV1 } from '../../../shared/api/generated/referral/referral';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { DEFAULT_TIMEZONE, dayAndTimeIn } from '../../../shared/date-texts';
import { CancelChangeDialog, ChangePixKeyDialog } from './pix-key-dialogs';
import { maskEmail, pixKeyState } from './pix-key';
import { PayoutDataForm } from './payout-data-form';
import { maskedTaxIdType } from './tax-id';

/** "28/09 às 14h" no fuso de São Paulo (o selo da troca em carência; Voz). */
export function shortDayTime({ at }: { at: string }): string {
  const { date, time } = dayAndTimeIn({ at, timezone: DEFAULT_TIMEZONE });
  return `${date} às ${time}`;
}

/**
 * Dados para receber (`/cerimonialista/dados-para-receber`, no menu do usuário; Repasse RN02,
 * RN03 e RN09; Penpot 07 e 15; decisões 358 e 359):
 * - o Alert "Cadastre seu CPF ou CNPJ e sua chave Pix para receber." enquanto falta algum
 *   dado, sem o Cadastrar, porque o formulário está logo abaixo (358(2));
 * - o cadastro (Penpot 07): o CPF ou CNPJ, o Tipo de chave e a Chave, só o que falta, com
 *   Salvar dados;
 * - o CPF ou CNPJ mascarado e só de leitura; a chave mascarada com o selo, Trocar chave e o
 *   Histórico de trocas (Penpot 15);
 * - o pedido esperando o link do e-mail (Confirmar a chave ou a troca pelo e-mail) e a troca
 *   em carência, com Cancelar troca.
 */
export function PayoutDataPage() {
  const { t } = useTranslation('planner');
  const referrer = useMyReferrerControllerReferrerV1();
  const pixKeys = usePayoutDataControllerListPixKeysV1();
  const me = useMeControllerMeV1();
  const failed = referrer.isError || pixKeys.isError;

  return (
    <div className="kore-payout-data">
      <PageHeader title={t('payoutData.title')} />
      {failed ? (
        <LoadErrorNotice
          onRetry={() => {
            void referrer.refetch();
            void pixKeys.refetch();
          }}
        />
      ) : !referrer.data || !pixKeys.data ? (
        <div className="kore-payout-data__loading">
          <Spinner label={t('payoutData.loading')} />
        </div>
      ) : (
        <PayoutData
          taxIdMasked={referrer.data.taxIdMasked}
          complete={referrer.data.payoutDataComplete}
          items={pixKeys.data.items}
          email={me.data ? maskEmail({ email: me.data.user.email }) : ''}
        />
      )}
    </div>
  );
}

function PayoutData({
  taxIdMasked,
  complete,
  items,
  email,
}: {
  taxIdMasked: string | null;
  complete: boolean;
  items: PixKeyResponse[];
  email: string;
}) {
  const { t } = useTranslation('planner');
  const { active, pending } = pixKeyState({ items, now: new Date() });
  // A primeira chave: sem chave ativa e sem pedido em andamento, o formulário a pede.
  const needsKey = !active && !pending;

  return (
    <>
      {/* Com a chave esperando o link, o aviso é o da confirmação (sugestão do Crivo no E18). */}
      {!complete && pending?.status !== 'pending_confirmation' && (
        <Alert tone="warning" className="kore-payout-data__notice">
          {t('payoutData.missing')}
        </Alert>
      )}
      {pending?.status === 'pending_confirmation' && (
        <Alert
          tone="info"
          className="kore-payout-data__notice"
          title={t(active ? 'payoutData.confirm.change' : 'payoutData.confirm.first')}
        >
          {t('payoutData.confirm.sent', { email })}
        </Alert>
      )}
      {taxIdMasked && <TaxIdCard masked={taxIdMasked} />}
      {(!taxIdMasked || needsKey) && (
        <PayoutDataForm askTaxId={!taxIdMasked} askPixKey={needsKey} />
      )}
      {(active || pending) && <PixKeyCard active={active} pending={pending} />}
    </>
  );
}

/** O documento cadastrado: o tipo, a máscara e a ajuda do suporte (Penpot 15). */
function TaxIdCard({ masked }: { masked: string }) {
  const { t } = useTranslation('planner');
  return (
    <section className="kore-payout-data__card" aria-labelledby="kore-payout-data-tax-id">
      <h2 id="kore-payout-data-tax-id" className="kore-payout-data__label">
        {t(`payoutData.taxId.${maskedTaxIdType({ masked })}`)}
      </h2>
      <p className="kore-payout-data__value">{masked}</p>
      <p className="kore-payout-data__hint">{t('payoutData.taxId.support')}</p>
    </section>
  );
}

/** Uma chave do cartão: a máscara, o tipo (sem titular nem cidade, 359(4)) e o selo. */
function PixKeyRow({ item }: { item: PixKeyResponse }) {
  const { t } = useTranslation('planner');
  return (
    <div className="kore-payout-data__key">
      <div className="kore-payout-data__key-text">
        <p className="kore-payout-data__value">{item.keyMasked}</p>
        <p className="kore-payout-data__hint">{t(`payoutData.pixKey.types.${item.keyType}`)}</p>
      </div>
      {item.status === 'active' ? (
        <Badge tone="success">{t('payoutData.pixKey.status.active')}</Badge>
      ) : item.status === 'pending_activation' ? (
        <Badge tone="warning">
          {t('payoutData.pixKey.status.activeFrom', {
            date: shortDayTime({ at: item.activeFrom ?? item.createdAt }),
          })}
        </Badge>
      ) : (
        <Badge tone="warning">{t('payoutData.pixKey.status.pending_confirmation')}</Badge>
      )}
    </div>
  );
}

/**
 * A chave Pix (Penpot 15): a ativa e, durante a troca, a nova. Com a troca em andamento,
 * "Até lá, os repasses ficam em espera." na carência (302(5)) e o Cancelar troca; sem ela,
 * Trocar chave. O Histórico de trocas fica sempre.
 */
function PixKeyCard({
  active,
  pending,
}: {
  active: PixKeyResponse | undefined;
  pending: PixKeyResponse | undefined;
}) {
  const { t } = useTranslation('planner');
  const [changing, setChanging] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const freeze = useFrozenAction();
  // O pedido em andamento se cancela: a troca (com uma chave ativa) e a primeira chave que
  // espera o link, que sem isso ficaria 30 min sem saída (360).
  const firstKey = active === undefined;

  return (
    <section
      className="kore-payout-data__card kore-payout-data__pix"
      aria-labelledby="kore-payout-data-pix"
    >
      <h2 id="kore-payout-data-pix" className="kore-payout-data__title">
        {t('payoutData.pixKey.label')}
      </h2>
      {active && <PixKeyRow item={active} />}
      {pending && <PixKeyRow item={pending} />}
      {pending?.cause === 'email_change' ? (
        // A janela da troca do e-mail de acesso (Conta RN04): a data, no lugar das 48 h.
        <p className="kore-payout-data__hint">
          {pending.activeFrom
            ? t(firstKey ? 'payoutData.emailChange.textFirst' : 'payoutData.emailChange.text', {
                dateTime: shortDayTime({ at: pending.activeFrom }),
              })
            : t('payoutData.emailChange.noDate')}
        </p>
      ) : (
        pending?.status === 'pending_activation' && (
          <p className="kore-payout-data__hint">{t('payoutData.pixKey.waiting')}</p>
        )
      )}
      <div className="kore-payout-data__pix-actions">
        {pending ? (
          <Button variant="secondary" onClick={() => setCanceling(true)}>
            {t(firstKey ? 'payoutData.cancelFirst.action' : 'payoutData.cancelChange.action')}
          </Button>
        ) : (
          active && (
            <Button
              variant="secondary"
              onClick={() => setChanging(true)}
              {...freeze.props({ id: 'kore-pix-key-change-frozen' })}
            >
              {t('payoutData.pixKey.change')}
            </Button>
          )
        )}
        <Link className="kore-payout-data__history" to={paths.plannerPayoutDataHistory}>
          {t('payoutData.history.title')}
        </Link>
      </div>
      {!pending && active && <ActionReason action={freeze} id="kore-pix-key-change-frozen" />}
      <ChangePixKeyDialog open={changing} onOpenChange={setChanging} />
      {pending && (
        <CancelChangeDialog
          open={canceling}
          onOpenChange={setCanceling}
          pixKeyId={pending.id}
          firstKey={firstKey}
        />
      )}
    </section>
  );
}
