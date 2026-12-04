import {
  ActionMenu,
  Badge,
  Button,
  EmptyState,
  Label,
  Select,
  Spinner,
  Switch,
  useToast,
} from '@kore-io/design';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useArea } from '../../../app/area';
import { downloadFile } from '../../../shared/api/download-file';
import {
  declaredGiftsControllerHideV1,
  declaredGiftsControllerUnhideV1,
  getDeclaredGiftsControllerExportV1Url,
  getDeclaredGiftsControllerListV1QueryKey,
} from '../../../shared/api/generated/gifts/gifts';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type {
  DeclaredGiftOptionResponse,
  DeclaredGiftResponse,
} from '../../../shared/api/generated/model';
import { apiErrorCode } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { dayAndTimeIn } from '../../../shared/date-texts';
import { formatRulePrice } from '../../../shared/money';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { useErrorMessage, useWriteLock } from '../../billing/lifecycle/blocked';
import { useActiveWedding, type Audience } from '../../guests/hooks/use-active-wedding';
import { useLoadMoreOnScroll } from '../../guests/hooks/use-load-more-on-scroll';
import { useDeclaredGifts } from './use-declared-gifts';

const EXPORT_HELP_ID = 'kore-declared-export-help';
const LOCK_REASON_ID = 'kore-declared-locked';

/**
 * Presentes › Informados (`/app/presentes/informados`; Presentes informados RN06 a RN09 e
 * RN13; decisões 375, 379, 380, 383, 396, 398 e 431): tabela a partir de 1024 px e cartões
 * abaixo, o selo com texto, sem total em R$. Só o casal vê o valor, a mensagem e quem
 * assinou, filtra os Ocultos, oculta e exporta; o servidor não manda o resto à colaboradora.
 */
export function DeclaredGiftsPage() {
  const { weddingId, audience, role } = useActiveWedding();
  const { data: me } = useMeControllerMeV1();
  const { support } = useArea();
  if (!weddingId) return null;
  // No Ver como o casal, o Admin vê como o casal e o suporte, como a colaboradora (RN08).
  const supportAdmin = support === true && me?.user.platformRole === 'admin';
  const timezone = me?.memberships.find((item) => item.weddingId === weddingId)?.timezone ?? null;
  return (
    <DeclaredGifts
      weddingId={weddingId}
      audience={audience}
      owner={role === 'owner' || supportAdmin}
      timezone={timezone}
    />
  );
}

function DeclaredGifts({
  weddingId,
  audience,
  owner,
  timezone,
}: {
  weddingId: string;
  audience: Audience;
  owner: boolean;
  timezone: string | null;
}) {
  const { t } = useTranslation('gifts');
  const { t: tCommon } = useTranslation('common');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const lock = useWriteLock();
  // O arquivo leva os dados para fora: no Ver como o casal, a API o recusa (437(10)).
  const exportReason = lock.kind === 'support' ? lock.reason : null;
  const filterId = useId();
  const hiddenId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [filter, setFilter] = useState<DeclaredGiftOptionResponse | null>(null);
  const [hidden, setHidden] = useState(false);
  const list = useDeclaredGifts({ weddingId, giftId: filter?.giftId ?? null, hidden });
  // Há o que exportar quando há avisos ativos, seja qual for o filtro na tela (RN09).
  const active = useDeclaredGifts({ weddingId, giftId: null, hidden: false, enabled: owner });
  const sentinel = useLoadMoreOnScroll({
    enabled: list.hasMore && !list.loadMoreFailed,
    onLoadMore: list.loadMore,
  });
  const listKey = getDeclaredGiftsControllerListV1QueryKey(weddingId);
  const refresh = () => queryClient.invalidateQueries({ queryKey: listKey });

  // Um clique, um pedido (decisão 430): quem trava é a ref.
  const busy = useRef(new Set<string>());
  const visibility = useMutation({
    mutationFn: ({ id, hide }: { id: string; hide: boolean }) =>
      (hide ? declaredGiftsControllerHideV1 : declaredGiftsControllerUnhideV1)(weddingId, id),
    onSettled: (_data, _error, { id }) => busy.current.delete(id),
  });

  function toggle({ id, hide }: { id: string; hide: boolean }) {
    if (busy.current.has(id)) return;
    busy.current.add(id);
    visibility.mutate(
      { id, hide },
      {
        onSuccess: async () => {
          await refresh();
          // A linha saiu da tela: o foco vai para o título, e não para o começo da página.
          heading.current?.focus();
          showToast({
            tone: 'success',
            message: t(hide ? 'declared.toasts.hidden' : 'declared.toasts.unhidden'),
          });
        },
        onError: (error) => {
          if (apiErrorCode({ error }) === 'DECLARATION_NOT_FOUND') {
            void refresh();
            showToast({ tone: 'danger', message: t('declared.errors.notFound') });
            return;
          }
          showToast({ tone: 'danger', message: errorMessage(error) });
        },
      },
    );
  }

  const exportLock = useRequestLock();
  const exporting = useMutation({
    mutationFn: () => downloadFile({ path: getDeclaredGiftsControllerExportV1Url(weddingId) }),
    onSuccess: () => showToast({ tone: 'success', message: t('declared.exported') }),
    onError: (error) => {
      const code = apiErrorCode({ error });
      if (code === 'NOTHING_TO_EXPORT') {
        void refresh();
        showToast({ tone: 'danger', message: t('declared.exportEmpty') });
        return;
      }
      showToast({
        tone: 'danger',
        message: code === 'RATE_LIMITED' ? t('declared.errors.exportLimit') : errorMessage(error),
      });
    },
    onSettled: () => exportLock.release(),
  });
  const nothingToExport = !active.isLoading && !active.isError && active.items.length === 0;

  const view = filter ? 'filtered' : hidden ? 'hidden' : 'empty';

  return (
    <section className="kore-declared" aria-labelledby="kore-declared-title">
      <div className="kore-declared__header">
        <div className="kore-declared__heading">
          <h2 id="kore-declared-title" ref={heading} className="kore-declared__title" tabIndex={-1}>
            {t('declared.title')}
          </h2>
          <p className="kore-declared__subtitle">{t(`declared.subtitle.${audience}`)}</p>
        </div>
        {owner && (
          <div className="kore-declared__export">
            <Button
              variant="secondary"
              disabled={
                exportReason !== null || active.isLoading || nothingToExport || exporting.isPending
              }
              aria-busy={exporting.isPending || undefined}
              {...((exportReason !== null || nothingToExport) && {
                'aria-describedby': exportReason !== null ? LOCK_REASON_ID : EXPORT_HELP_ID,
              })}
              onClick={() => exportLock.run(() => exporting.mutate())}
            >
              {t('declared.export')}
            </Button>
            {nothingToExport && exportReason === null && (
              <p id={EXPORT_HELP_ID} className="kore-declared__help">
                {t('declared.exportEmpty')}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="kore-declared__filters">
        <div className="kore-declared__filter">
          <Label htmlFor={filterId}>{t('declared.filters.gift')}</Label>
          <Select
            id={filterId}
            value={filter?.giftId ?? ''}
            onChange={(event) =>
              setFilter(list.options.find((item) => item.giftId === event.target.value) ?? null)
            }
          >
            <option value="">{t('declared.filters.allGifts')}</option>
            {/* O presente escolhido fica no seletor mesmo sem nenhum aviso nesta visão. */}
            {filter && !list.options.some((item) => item.giftId === filter.giftId) && (
              <option value={filter.giftId}>{filter.title}</option>
            )}
            {list.options.map((option) => (
              <option key={option.giftId} value={option.giftId}>
                {option.title}
              </option>
            ))}
          </Select>
        </div>
        {owner && (
          <label className="kore-declared__switch" htmlFor={hiddenId}>
            <Switch
              id={hiddenId}
              checked={hidden}
              onChange={(event) => {
                setHidden(event.target.checked);
                setFilter(null);
              }}
            />
            <span>{t('declared.filters.hidden')}</span>
          </label>
        )}
      </div>

      {owner && lock.reason && (
        <p id={LOCK_REASON_ID} className="kore-declared__help">
          {lock.reason}
        </p>
      )}

      {list.isError ? (
        <LoadErrorNotice onRetry={list.retry} />
      ) : list.isLoading ? (
        <div aria-busy="true">
          <Spinner label={t('declared.loading')} className="kore-declared__spinner" />
          <ul className="kore-declared__skeletons" aria-hidden="true">
            {[0, 1, 2].map((item) => (
              <li key={item} className="kore-declared__skeleton" />
            ))}
          </ul>
        </div>
      ) : list.items.length === 0 ? (
        <EmptyState
          icon={<Gift />}
          title={t(`declared.${view}.title`)}
          {...(view === 'empty' && { description: t('declared.empty.description') })}
          {...(view === 'filtered' && {
            action: (
              <Button variant="secondary" onClick={() => setFilter(null)}>
                {t('declared.filtered.clear')}
              </Button>
            ),
          })}
        />
      ) : (
        <>
          <DeclaredTable
            items={list.items}
            owner={owner}
            hidden={hidden}
            lockReason={lock.reason}
            timezone={timezone}
            onToggle={(id) => toggle({ id, hide: !hidden })}
          />
          {list.hasMore && !list.loadMoreFailed && (
            <div ref={sentinel} className="kore-declared__sentinel" aria-hidden="true" />
          )}
          {list.loadMoreFailed && !list.isLoadingMore && (
            <div className="kore-declared__more">
              <Button variant="secondary" onClick={list.loadMore}>
                {tCommon('retry')}
              </Button>
            </div>
          )}
          {list.isLoadingMore && (
            <div className="kore-declared__more">
              <Spinner label={t('declared.loading')} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

function DeclaredTable({
  items,
  owner,
  hidden,
  lockReason,
  timezone,
  onToggle,
}: {
  items: readonly DeclaredGiftResponse[];
  owner: boolean;
  hidden: boolean;
  lockReason: string | null;
  timezone: string | null;
  onToggle: (declarationId: string) => void;
}) {
  const { t } = useTranslation('gifts');
  return (
    <table className="kore-declared__table">
      <caption className="kore-declared__caption">{t('declared.title')}</caption>
      <thead>
        <tr>
          <th scope="col" className="kore-declared__col-party">
            {t('declared.columns.party')}
          </th>
          {owner && (
            <th scope="col" className="kore-declared__col-signer">
              {t('declared.columns.signer')}
            </th>
          )}
          <th scope="col" className="kore-declared__col-gift">
            {t('declared.columns.gift')}
          </th>
          {owner && (
            <th scope="col" className="kore-declared__col-amount">
              {t('declared.columns.amount')}
            </th>
          )}
          {owner && (
            <th scope="col" className="kore-declared__col-message">
              {t('declared.columns.message')}
            </th>
          )}
          <th scope="col" className="kore-declared__col-date">
            {t('declared.columns.date')}
          </th>
          {owner && <td className="kore-declared__col-actions" />}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const party = item.partyName ?? t('declared.removedParty');
          const { date, time } = dayAndTimeIn({ at: item.createdAt, timezone });
          // Sem assinatura num grupo que existe, a pessoa foi expurgada (RN13; 383).
          const signer = item.signerName ?? (item.partyName ? t('declared.removedPerson') : null);
          return (
            <tr key={item.id}>
              <td className="kore-declared__party">{party}</td>
              {owner && <Cell label={t('declared.columns.signer')} value={signer} />}
              <td>
                <CardLabel>{t('declared.columns.gift')}</CardLabel>
                <span className="kore-declared__gift">{item.giftTitle}</span>
                <Badge tone="info" className="kore-declared__seal">
                  {t('declared.seal')}
                </Badge>
              </td>
              {owner && (
                <Cell
                  label={t('declared.columns.amount')}
                  value={
                    item.amountCents === undefined
                      ? null
                      : formatRulePrice({ cents: item.amountCents })
                  }
                />
              )}
              {owner && <Cell label={t('declared.columns.message')} value={item.message ?? null} />}
              <Cell
                label={t('declared.columns.date')}
                value={t('declared.dateAndTime', { date, time })}
              />
              {owner && (
                <td className="kore-declared__actions">
                  <ActionMenu
                    label={
                      item.partyName
                        ? t('declared.menu', { party })
                        : t('declared.menuRemovedParty')
                    }
                    groups={[
                      [
                        {
                          id: hidden ? 'unhide' : 'hide',
                          label: t(hidden ? 'declared.unhide' : 'declared.hide'),
                          ...(lockReason && { disabled: true, disabledReason: lockReason }),
                          onSelect: () => onToggle(item.id),
                        },
                      ],
                    ]}
                  />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Uma célula; vazia, "—" na tabela, e a linha some no cartão (396 e 398). */
function Cell({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) {
    return (
      <td className="kore-declared__empty-cell">
        <span aria-hidden="true">—</span>
      </td>
    );
  }
  return (
    <td>
      <CardLabel>{label}</CardLabel>
      <span className="kore-declared__value">{value}</span>
    </td>
  );
}

/** O nome da coluna no cartão do celular e do tablet; a tabela já tem o cabeçalho. */
function CardLabel({ children }: { children: ReactNode }) {
  return (
    <span className="kore-declared__label" aria-hidden="true">
      {children}:{' '}
    </span>
  );
}
