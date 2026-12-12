import { shownName } from '../../../shared/deleted-account';
import { Alert, Button, EmptyState, PageHeader, Spinner } from '@kore-io/design';
import { ArrowLeft, Users } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { paths } from '../../../app/paths';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type { AdminReferrerHeaderResponse } from '../../../shared/api/generated/model';
import { ApiError } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useAdminTitle } from '../layout/use-admin-title';
import { ReferrerBadge } from '../referrers/referrer-badge';
import { fullDay } from '../wedding/wedding-texts';
import { AdjustmentDialog } from './adjustment-dialog';
import { ClosingPanel } from './closing-panel';
import { CommissionsTab } from './commissions-tab';
import { PayoutsTab } from './payouts-tab';
import { ReferrerBlockDialog } from './referrer-block-dialog';
import { ReferrerDetailContext, useReferrerDetail } from './referrer-detail';
import { ReferrerProfile } from './referrer-profile';
import { readTab, ReferrerTabs } from './referrer-tabs';
import { WeddingsTab } from './weddings-tab';

/**
 * O detalhe de quem indica (`/admin/cerimonialistas/:id`; Backoffice - cobrança RN08; Voz,
 * página 11; decisões 423 e 424): o cabeçalho com as ações do Admin, o Perfil e as abas
 * Casamentos, Comissões e, só no Admin, Repasses. Admin e suporte.
 */
export function AdminReferrerPage() {
  const { t } = useTranslation('admin');
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const me = useMeControllerMeV1();
  const admin = me.data?.user.platformRole === 'admin';
  const tab = readTab({ value: search.get('tab'), admin });
  const { query: detail, referrer } = useReferrerDetail({ referrerId: id, tab });
  useAdminTitle(referrer ? shownName(referrer) : t('nav.planners'));

  if (!referrer) {
    return (
      <div className="kore-admin-referrer">
        <BackLink />
        {detail.isError ? (
          // O 404, e o endereço que não é de um cadastro (400): não adianta tentar de novo.
          detail.error instanceof ApiError &&
          (detail.error.status === 404 || detail.error.status === 400) ? (
            <EmptyState icon={<Users />} title={t('referrer.notFound')} titleAs="h2" />
          ) : (
            <LoadErrorNotice onRetry={() => void detail.refetch()} />
          )
        ) : (
          <div className="kore-admin-referrer__loading">
            <Spinner label={t('referrer.loading')} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="kore-admin-referrer">
      <BackLink />
      <Header referrer={referrer} admin={admin} />
      {referrer.block && <BlockNotice block={referrer.block} />}
      <ReferrerProfile referrer={referrer} admin={admin} />
      {admin && referrer.closing && <ClosingPanel referrer={referrer} closing={referrer.closing} />}
      <ReferrerTabs current={tab} admin={admin} />
      <ReferrerDetailContext value={detail}>
        {tab === 'weddings' && <WeddingsTab />}
        {tab === 'commissions' && <CommissionsTab referrerId={id} admin={admin} />}
        {tab === 'payouts' && <PayoutsTab />}
      </ReferrerDetailContext>
    </div>
  );
}

/** Volta à lista com os filtros de onde veio. */
function BackLink() {
  const { t } = useTranslation('admin');
  const state = useLocation().state as { list?: string } | null;
  return (
    <Link className="kore-admin-referrer__back" to={`${paths.adminPlanners}${state?.list ?? ''}`}>
      <ArrowLeft aria-hidden="true" />
      {t('referrer.back')}
    </Link>
  );
}

/** O nome, "assinatura · cidades" com o selo e, para o Admin, as ações. */
function Header({ referrer, admin }: { referrer: AdminReferrerHeaderResponse; admin: boolean }) {
  const { t } = useTranslation('admin');
  const blockButton = useRef<HTMLButtonElement>(null);
  const adjustButton = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<{ blocked: boolean } | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const blocked = referrer.status === 'blocked';
  const about = [referrer.creditName, referrer.cities.join(', ')].filter(Boolean).join(' · ');
  return (
    <>
      <PageHeader
        title={shownName(referrer)}
        description={
          <span className="kore-admin-referrer__summary">
            {about && <span>{about}</span>}
            <ReferrerBadge status={referrer.status} />
          </span>
        }
        {...(admin && {
          actions: (
            <div className="kore-admin-referrer__actions">
              <Button ref={adjustButton} variant="secondary" onClick={() => setAdjusting(true)}>
                {t('referrer.adjust.button')}
              </Button>
              {/* A API recusa na conta excluída (499(5)). */}
              {!referrer.accountDeleted && (
                <Button
                  ref={blockButton}
                  variant="secondary"
                  onClick={() => setAsking({ blocked })}
                >
                  {t(blocked ? 'weddings.menu.unblock' : 'weddings.menu.block')}
                </Button>
              )}
            </div>
          ),
        })}
      />
      {asking && (
        <ReferrerBlockDialog
          referrerId={referrer.id}
          name={shownName(referrer)}
          blocked={asking.blocked}
          returnFocusRef={blockButton}
          onClose={() => setAsking(null)}
        />
      )}
      {adjusting && (
        <AdjustmentDialog
          referrerId={referrer.id}
          name={shownName(referrer)}
          returnFocusRef={adjustButton}
          onClose={() => setAdjusting(false)}
        />
      )}
    </>
  );
}

/** "Bloqueio de 20/09/2026 por Renata Lima" e o motivo (423(7)). */
function BlockNotice({ block }: { block: NonNullable<AdminReferrerHeaderResponse['block']> }) {
  const { t } = useTranslation('admin');
  const date = fullDay(block.blockedAt);
  const name = block.blockedBy?.name;
  return (
    <Alert tone="warning">
      <span className="kore-admin-referrer__block">
        <span>
          {name ? t('referrer.blockedBy', { date, name }) : t('referrer.blockedOn', { date })}
        </span>
        {block.reason && <span>{t('referrer.blockReason', { reason: block.reason })}</span>}
      </span>
    </Alert>
  );
}
