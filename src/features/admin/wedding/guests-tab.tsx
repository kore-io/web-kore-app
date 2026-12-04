import { ActionMenu, Badge, EmptyState } from '@kore-io/design';
import { Users } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AdminWeddingGuestResponse,
  AdminWeddingGuestsResponse,
} from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { Pagination } from '../../../shared/components/pagination';
import { EraseGuestDialog } from './erase-guest-dialog';
import { TabState } from './tab-state';
import { useLastPage, useTabPage } from './use-tab-page';
import { NO_DATA } from './wedding-texts';

type Target = { id: string; name: string; trigger: { current: HTMLElement | null } };

/**
 * A aba Convidados (Backoffice - acesso RN06 e RN10; decisões 125(b) e 395(8)): só o grupo e o
 * nome, 100 por página, para o Remover dados a pedido do titular.
 */
export function GuestsTab({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation('admin');
  const [page, setPage] = useTabPage();
  // O Dialog fica fora da lista: a releitura depois de remover não o desmonta.
  const [target, setTarget] = useState<Target | null>(null);
  return (
    <>
      <TabState
        weddingId={weddingId}
        tab="guests"
        page={page}
        loading={t('wedding.guests.loading')}
      >
        {(guests, busy) => (
          <Guests guests={guests} busy={busy} page={page} setPage={setPage} onErase={setTarget} />
        )}
      </TabState>
      {target && (
        <EraseGuestDialog
          weddingId={weddingId}
          guest={target}
          returnFocusRef={target.trigger}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  );
}

function Guests({
  guests,
  busy,
  page,
  setPage,
  onErase,
}: {
  guests: AdminWeddingGuestsResponse;
  busy: boolean;
  page: number;
  setPage: (page: number) => void;
  onErase: (target: Target) => void;
}) {
  const { t } = useTranslation('admin');
  useLastPage({ data: guests, page, setPage, busy });
  if (guests.total === 0) {
    return <EmptyState icon={<Users />} title={t('wedding.guests.empty')} />;
  }
  const header = {
    group: t('wedding.guests.columns.group'),
    name: t('wedding.guests.columns.name'),
  };
  const columns = [
    { id: 'group', header: header.group },
    { id: 'name', header: header.name },
    {
      id: 'actions',
      header: t('weddings.columns.actions'),
      size: 'xs' as const,
      hideHeader: true,
      actions: true,
    },
  ];
  return (
    <div className="kore-admin-wedding__results" aria-busy={busy}>
      <DataTable label={t('wedding.tabs.guests')} columns={columns}>
        {guests.items.map((guest) => (
          <DataTableRow key={guest.guestId}>
            <DataTableCell label={header.group}>{guest.partyName}</DataTableCell>
            <DataTableCell primary>
              <span className="kore-admin-wedding__guest">
                <span>{guest.name ?? NO_DATA}</span>
                {guest.inTrash && <Badge tone="neutral">{t('wedding.guests.inTrash')}</Badge>}
              </span>
            </DataTableCell>
            <DataTableCell actions>
              {/* A vaga sem nome não tem a quem se referir no pedido. */}
              {guest.name !== null && <GuestMenu guest={guest} onErase={onErase} />}
            </DataTableCell>
          </DataTableRow>
        ))}
      </DataTable>
      {guests.total > guests.pageSize && (
        <Pagination
          page={guests.page}
          pageSize={guests.pageSize}
          total={guests.total}
          onPageChange={setPage}
          labels={{
            navigation: t('wedding.guests.pagination'),
            summary: (range) => t('weddings.pagination.summary', range),
            previous: t('weddings.pagination.previous'),
            next: t('weddings.pagination.next'),
          }}
        />
      )}
    </div>
  );
}

function GuestMenu({
  guest,
  onErase,
}: {
  guest: AdminWeddingGuestResponse;
  onErase: (target: Target) => void;
}) {
  const { t } = useTranslation('admin');
  const wrapper = useRef<HTMLSpanElement>(null);
  const name = guest.name ?? NO_DATA;
  return (
    <span ref={wrapper}>
      <ActionMenu
        label={t('wedding.guests.menu', { name })}
        sheetTitle={name}
        groups={[
          [
            {
              id: 'erase',
              label: t('wedding.erase.menu'),
              destructive: true,
              onSelect: () =>
                onErase({
                  id: guest.guestId,
                  name,
                  trigger: { current: wrapper.current?.querySelector('button') ?? null },
                }),
            },
          ],
        ]}
      />
    </span>
  );
}
