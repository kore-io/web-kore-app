import { ActionMenu, Badge, type BadgeTone } from '@kore-io/design';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type {
  AdminWeddingRowResponse,
  AdminWeddingRowResponseDisplayStatus,
} from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { numericDate } from '../../../shared/date-texts';
import { formatRsvpPercent } from '../../../shared/rsvp-percent';

/** As cores dos selos de casamento (Voz; Navegação do Backoffice): o Bloqueado em vermelho. */
const TONES: Record<AdminWeddingRowResponseDisplayStatus, BadgeTone> = {
  awaiting_couple: 'warning',
  draft: 'neutral',
  awaiting_payment: 'warning',
  published: 'success',
  grace: 'warning',
  post_event: 'info',
  expired: 'neutral',
  blocked: 'danger',
};

const NO_DATA = '—';

/** Quem abriu um Dialog pelo ⋮ recebe o foco de volta. */
export type OnToggleBlock = (input: {
  wedding: AdminWeddingRowResponse;
  trigger: HTMLElement | null;
}) => void;

/**
 * A lista de Casamentos (Backoffice - acesso RN05; Voz, página 05): Casal · Slug · Data ·
 * Status · Origem · RSVP · Saída do ar e o ⋮. Até 1279, cartões: o casal e o selo, "slug ·
 * data" e "Origem · RSVP · Sai do ar em".
 */
export function WeddingsList({
  weddings,
  onToggleBlock,
}: {
  weddings: AdminWeddingRowResponse[];
  onToggleBlock: OnToggleBlock;
}) {
  const { t } = useTranslation('admin');
  const header = {
    couple: t('weddings.columns.couple'),
    slug: t('weddings.columns.slug'),
    date: t('weddings.columns.date'),
    status: t('weddings.columns.status'),
    origin: t('weddings.columns.origin'),
    rsvp: t('weddings.columns.rsvp'),
    endDate: t('weddings.columns.endDate'),
  };
  // As 8 colunas em 1280 com a Sidebar: cada uma na medida do seu conteúdo (o selo "Aguardando
  // pagamento" é o mais largo), e a sobra vai ao Casal e ao Slug, que quebram linha.
  const columns = [
    { id: 'couple', header: header.couple },
    { id: 'slug', header: header.slug },
    { id: 'date', header: header.date, size: { minRem: 4.75, maxPx: 96 } },
    { id: 'status', header: header.status, size: { minRem: 11.5, maxPx: 192 } },
    { id: 'origin', header: header.origin, size: { minRem: 6, maxPx: 112 } },
    { id: 'rsvp', header: header.rsvp, size: { minRem: 3, maxPx: 56 } },
    { id: 'endDate', header: header.endDate, size: { minRem: 5.75, maxPx: 104 } },
    {
      id: 'actions',
      header: t('weddings.columns.actions'),
      size: { minRem: 2.5, maxPx: 48 },
      hideHeader: true,
      actions: true,
    },
  ];
  return (
    <DataTable
      label={t('nav.weddings')}
      columns={columns}
      wide
      className="kore-admin-weddings__table"
    >
      {weddings.map((wedding) => {
        const date = wedding.eventDate ? numericDate(wedding.eventDate) : null;
        const endDate = wedding.endDate ? numericDate(wedding.endDate) : null;
        const rsvp =
          wedding.rsvpPercent === null ? null : formatRsvpPercent({ percent: wedding.rsvpPercent });
        const origin = t(`weddings.origin.${wedding.origin}`);
        return (
          <DataTableRow key={wedding.id}>
            <DataTableCell primary>{wedding.coupleNames}</DataTableCell>
            <DataTableCell
              label={header.slug}
              className="kore-admin-weddings__meta"
              cardText={t('weddings.card.meta', {
                slug: wedding.slug ?? NO_DATA,
                date: date ?? NO_DATA,
              })}
            >
              {wedding.slug}
            </DataTableCell>
            <DataTableCell label={header.date} className="kore-admin-weddings__table-only">
              {date}
            </DataTableCell>
            <DataTableCell>
              <Badge tone={TONES[wedding.displayStatus]}>
                {t(`weddings.status.${wedding.displayStatus}`)}
              </Badge>
            </DataTableCell>
            <DataTableCell
              label={header.origin}
              className="kore-admin-weddings__meta"
              cardText={t('weddings.card.summary', {
                origin,
                rsvp: rsvp ?? NO_DATA,
                endDate: endDate ?? NO_DATA,
              })}
            >
              {origin}
            </DataTableCell>
            <DataTableCell label={header.rsvp} className="kore-admin-weddings__table-only">
              {rsvp}
            </DataTableCell>
            <DataTableCell label={header.endDate} className="kore-admin-weddings__table-only">
              {endDate}
            </DataTableCell>
            <DataTableCell actions>
              <RowMenu wedding={wedding} onToggleBlock={onToggleBlock} />
            </DataTableCell>
          </DataTableRow>
        );
      })}
    </DataTable>
  );
}

/**
 * O ⋮ da linha: Ver detalhes e Bloquear ou Desbloquear, para o Admin e o suporte (RN02). O
 * Ver como o casal chega no E28 (decisão 388(6)).
 */
function RowMenu({
  wedding,
  onToggleBlock,
}: {
  wedding: AdminWeddingRowResponse;
  onToggleBlock: OnToggleBlock;
}) {
  const { t } = useTranslation('admin');
  const navigate = useNavigate();
  const wrapper = useRef<HTMLSpanElement>(null);
  return (
    <span ref={wrapper}>
      <ActionMenu
        label={t('weddings.menu.label', { couple: wedding.coupleNames })}
        groups={[
          [
            {
              id: 'details',
              label: t('weddings.menu.details'),
              onSelect: () => void navigate(paths.adminWedding.replace(':id', wedding.id)),
            },
          ],
          [
            {
              id: 'block',
              label: t(wedding.blocked ? 'weddings.menu.unblock' : 'weddings.menu.block'),
              destructive: !wedding.blocked,
              onSelect: () =>
                onToggleBlock({
                  wedding,
                  trigger: wrapper.current?.querySelector('button') ?? null,
                }),
            },
          ],
        ]}
      />
    </span>
  );
}
