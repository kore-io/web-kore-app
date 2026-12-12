import { shownName } from '../../../shared/deleted-account';
import { Button } from '@kore-io/design';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AdminReferrerHeaderResponse } from '../../../shared/api/generated/model';
import { Panel } from '../../../shared/components/panel';
import { ValueList, ValueRow } from '../../../shared/components/value-list';
import { DeleteAccountAction } from '../data-requests/delete-account-action';
import { fullDay, NO_DATA } from '../wedding/wedding-texts';
import { ReferrerAccessEmail } from './referrer-access-email';
import { TaxIdDialog } from './tax-id-dialog';
import { useRefreshReferrer } from './use-refresh-referrer';

/**
 * O Perfil de quem indica (Backoffice - cobrança RN08; Voz, página 11; decisões 74, 75 e
 * 423(7)): o documento só mascarado, com o Corrigir do Admin, e o percentual em leitura.
 */
export function ReferrerProfile({
  referrer,
  admin,
}: {
  referrer: AdminReferrerHeaderResponse;
  admin: boolean;
}) {
  const { t } = useTranslation('admin');
  const button = useRef<HTMLButtonElement>(null);
  const [correcting, setCorrecting] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const refresh = useRefreshReferrer(referrer.id);
  const rate = t('referrer.profile.percent', { rate: referrer.ratePercent });
  return (
    <Panel title={t('referrer.profile.title')}>
      <ValueList>
        <ValueRow label={t('referrer.profile.email')} value={referrer.email ?? NO_DATA} />
        {referrer.creditName && (
          <ValueRow label={t('referrer.profile.creditName')} value={referrer.creditName} />
        )}
        <ValueRow
          label={t('referrer.profile.cities')}
          value={referrer.cities.join(', ') || NO_DATA}
        />
        <ValueRow label={t('referrer.profile.since')} value={fullDay(referrer.createdAt)} />
        <ValueRow label={t('referrer.taxId.label')} value={referrer.taxIdMasked ?? NO_DATA} />
        <ValueRow
          label={t('referrer.profile.rate')}
          value={referrer.rateIsDefault ? t('referrer.profile.defaultRate', { rate }) : rate}
        />
      </ValueList>
      {/* Na conta excluída, o documento é a conferência da chave do encerramento (499(5)). */}
      {admin && !referrer.accountDeleted && (
        <Button
          ref={button}
          variant="secondary"
          className="kore-admin-referrer__correct"
          onClick={() => setCorrecting(true)}
        >
          {t('referrer.taxId.button')}
        </Button>
      )}
      <ReferrerAccessEmail referrer={referrer} admin={admin} />
      <div ref={area} tabIndex={-1} className="kore-admin-referrer__deletion">
        <DeleteAccountAction
          admin={admin}
          deletionState={referrer.deletionState}
          userId={referrer.userId}
          name={referrer.name}
          checks={{ kind: 'referrer', taxId: referrer.taxIdMasked !== null }}
          fallbackRef={area}
          onDone={refresh}
        />
      </div>
      {correcting && (
        <TaxIdDialog
          referrerId={referrer.id}
          name={shownName(referrer)}
          returnFocusRef={button}
          onClose={() => setCorrecting(false)}
        />
      )}
    </Panel>
  );
}
