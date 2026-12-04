import { Button, EmptyState, PageHeader, Spinner } from '@kore-io/design';
import { ArrowLeft, Heart } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { paths } from '../../../app/paths';
import { useAdminWeddingsControllerDetailV1 } from '../../../shared/api/generated/admin/admin';
import type { AdminWeddingGeneralResponse } from '../../../shared/api/generated/model';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { ApiError } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { numericDate } from '../../../shared/date-texts';
import { useAdminTitle } from '../layout/use-admin-title';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { AdminWeddingBadge } from '../weddings/wedding-badge';
import { WeddingBlockDialog } from '../weddings/wedding-block-dialog';
import { BillingTab } from './billing-tab';
import { GeneralTab } from './general-tab';
import { GuestsTab } from './guests-tab';
import { LogTab } from './log-tab';
import { NumbersTab } from './numbers-tab';
import { ViewAsDialog } from './view-as-dialog';
import { readTab, WeddingTabs } from './wedding-tabs';
import { fullDay, NO_DATA } from './wedding-texts';

/**
 * O detalhe de um casamento no Backoffice (`/admin/casamentos/:id`; Backoffice - acesso RN06;
 * Voz, página 07; decisões 316(2) e 395): o cabeçalho com Bloquear ou Desbloquear e as abas
 * Geral, Números, Convidados e Log. Admin e suporte; cada leitura vai ao log.
 */
export function AdminWeddingPage() {
  const { t } = useTranslation('admin');
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const me = useMeControllerMeV1();
  const admin = me.data?.user.platformRole === 'admin';
  const asked = readTab(search.get('tab'));
  // O suporte não tem a aba Cobrança: pelo endereço, cai na Geral (420(19)).
  const tab = asked === 'billing' && !admin ? 'general' : asked;
  const detail = useAdminWeddingsControllerDetailV1(id, { tab: 'general' });
  useRefetchFailureToast(detail);
  const wedding = detail.data?.general;
  const purged = wedding?.status === 'purged';
  useAdminTitle(
    purged ? t('wedding.tombstone.title') : (wedding?.coupleNames ?? t('nav.weddings')),
  );

  if (!wedding) {
    return (
      <div className="kore-admin-wedding">
        <BackLink />
        {detail.isError ? (
          // O 404, e o endereço que não é de um casamento (400): não adianta tentar de novo.
          detail.error instanceof ApiError &&
          (detail.error.status === 404 || detail.error.status === 400) ? (
            <EmptyState icon={<Heart />} title={t('wedding.notFound')} titleAs="h2" />
          ) : (
            <LoadErrorNotice onRetry={() => void detail.refetch()} />
          )
        ) : (
          <div className="kore-admin-wedding__loading">
            <Spinner label={t('wedding.loading')} />
          </div>
        )}
      </div>
    );
  }

  if (wedding.status === 'purged') {
    // A lápide (RN06): sem abas nem ações (395(6)).
    return (
      <div className="kore-admin-wedding">
        <BackLink />
        <PageHeader title={t('wedding.tombstone.title')} />
        {wedding.purgedAt && (
          <p className="kore-admin-wedding__text">
            {t('wedding.tombstone.text', { date: fullDay(wedding.purgedAt) })}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="kore-admin-wedding">
      <BackLink />
      <Header wedding={wedding} />
      <WeddingTabs current={tab} admin={admin} />
      {tab === 'general' && <GeneralTab wedding={wedding} />}
      {tab === 'numbers' && <NumbersTab weddingId={id} />}
      {tab === 'guests' && <GuestsTab weddingId={id} />}
      {tab === 'billing' && <BillingTab weddingId={id} couple={wedding.coupleNames ?? NO_DATA} />}
      {tab === 'log' && <LogTab weddingId={id} />}
    </div>
  );
}

/** Volta à lista com os filtros de onde veio. */
function BackLink() {
  const { t } = useTranslation('admin');
  const state = useLocation().state as { list?: string } | null;
  return (
    <Link className="kore-admin-wedding__back" to={`${paths.adminWeddings}${state?.list ?? ''}`}>
      <ArrowLeft aria-hidden="true" />
      {t('wedding.back')}
    </Link>
  );
}

/**
 * O casal, "slug · data" com o selo, o Ver como o casal e o Bloquear ou Desbloquear (RN02,
 * RN05 e RN08).
 */
function Header({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<AdminWeddingGeneralResponse | null>(null);
  const { coupleNames = NO_DATA, blocked = false, displayStatus } = wedding;
  return (
    <>
      <PageHeader
        title={coupleNames}
        description={
          <span className="kore-admin-wedding__summary">
            <span>
              {t('weddings.card.meta', {
                slug: wedding.slug ?? NO_DATA,
                date: wedding.eventDate ? numericDate(wedding.eventDate) : NO_DATA,
              })}
            </span>
            {displayStatus && <AdminWeddingBadge status={displayStatus} />}
          </span>
        }
        actions={
          <div className="kore-admin-wedding__header-actions">
            <ViewAs wedding={wedding} />
            <Button ref={button} variant="secondary" onClick={() => setAsking(wedding)}>
              {t(blocked ? 'weddings.menu.unblock' : 'weddings.menu.block')}
            </Button>
          </div>
        }
      />
      {asking && (
        <WeddingBlockDialog
          wedding={{
            id: asking.id,
            coupleNames: asking.coupleNames ?? NO_DATA,
            blocked: asking.blocked ?? false,
            status: asking.status,
          }}
          returnFocusRef={button}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

/**
 * O Ver como o casal (RN08; decisão 77): em todo status com dono, também bloqueado e em
 * retenção; sem dono, desabilitado com o motivo.
 */
function ViewAs({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  const button = useRef<HTMLButtonElement>(null);
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const ownerless = !(wedding.people ?? []).some((person) => person.role === 'owner');
  return (
    <div className="kore-admin-wedding__view-as">
      <Button
        ref={button}
        variant="secondary"
        disabled={ownerless}
        {...(ownerless && { 'aria-describedby': reasonId })}
        onClick={() => setOpen(true)}
      >
        {t('wedding.viewAs.button')}
      </Button>
      {ownerless && (
        <p id={reasonId} className="kore-admin-wedding__meta">
          {t('wedding.viewAs.noOwner')}
        </p>
      )}
      {open && (
        <ViewAsDialog
          weddingId={wedding.id}
          couple={(wedding.coupleNames ?? NO_DATA).replace(' & ', ' e ')}
          returnFocusRef={button}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
