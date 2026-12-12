import { shownName } from '../../../shared/deleted-account';
import * as RadixDialog from '@radix-ui/react-dialog';
import { Badge, IconButton, Input, Spinner } from '@kore-io/design';
import { Search, X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { paths } from '../../../app/paths';
import { useAdminInsightsControllerSearchV1 } from '../../../shared/api/generated/admin/admin';
import type { AdminSearchResponse } from '../../../shared/api/generated/model';
import { useDebouncedValue } from '../../../shared/hooks/use-debounced-value';

/*
 * A busca global da Topbar (Backoffice - acesso RN03; Voz, página 01; decisão 415(1) e (2)):
 * casal, slug, e-mail ou código de indicação, de 2 letras em diante; até 3 resultados por
 * grupo (sem o de Vendedores, fora do lançamento). Cada busca vai ao log, com o termo em hash.
 * No celular, abre em tela cheia.
 */

const SEARCH_MIN = 2;
const SEARCH_MAX = 100;
const SEARCH_DELAY_MS = 300;
const PER_GROUP = 3;

function useSearch(draft: string) {
  const query = draft.trim();
  const debounced = useDebouncedValue({ value: query, delayMs: SEARCH_DELAY_MS });
  const search = useAdminInsightsControllerSearchV1(
    { q: debounced },
    { query: { enabled: debounced.length >= SEARCH_MIN } },
  );
  const current = query === debounced;
  const data = current && query.length >= SEARCH_MIN ? search.data : undefined;
  return {
    query,
    active: query.length >= SEARCH_MIN,
    results: data && shown(data),
    failed: current && query.length >= SEARCH_MIN && search.isError && !data,
  };
}

function shown({ weddings, referrers }: AdminSearchResponse) {
  const planners = referrers.filter((referrer) => referrer.kind === 'planner');
  const result = {
    weddings: weddings.slice(0, PER_GROUP),
    planners: planners.slice(0, PER_GROUP),
  };
  return { ...result, total: result.weddings.length + result.planners.length };
}

/** As setas andam entre o campo e os resultados. */
function moveFocus({ event, field }: { event: KeyboardEvent<HTMLElement>; field: Element | null }) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  // Dos dois campos da Topbar, só o focado entra na volta.
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('input, a[href]')].filter(
    (item) => item.tagName !== 'INPUT' || item === field,
  );
  const from = items.indexOf(event.target as HTMLElement);
  if (from < 0) return;
  event.preventDefault();
  items[from + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
}

function Results({
  search,
  onChoose,
}: {
  search: ReturnType<typeof useSearch>;
  onChoose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { t: tAccess } = useTranslation('access');
  const { query, results, failed } = search;
  const weddingsId = useId();
  const plannersId = useId();
  if (failed) {
    return (
      <p className="kore-admin-search__message">
        {tAccess('alerts.generic.title')}. {tAccess('alerts.generic.description')}
      </p>
    );
  }
  if (!results) {
    return (
      <div className="kore-admin-search__loading" aria-hidden="true">
        <Spinner label={t('shell.search.loading')} />
      </div>
    );
  }
  if (results.total === 0) {
    return (
      <p className="kore-admin-search__message">{t('weddings.referrer.noResults', { query })}</p>
    );
  }
  return (
    <>
      {results.weddings.length > 0 && (
        <section aria-labelledby={weddingsId}>
          <h2 id={weddingsId} className="kore-admin-search__group">
            {t('shell.search.weddings')}
          </h2>
          <ul>
            {results.weddings.map((wedding) => (
              <li key={wedding.id}>
                <Link
                  className="kore-admin-search__result"
                  to={paths.adminWedding.replace(':id', wedding.id)}
                  onClick={onChoose}
                >
                  <span className="kore-admin-search__name">{wedding.coupleNames}</span>
                  <span className="kore-admin-search__description">
                    {[wedding.slug, t(`weddings.status.${wedding.displayStatus}`)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {results.planners.length > 0 && (
        <section aria-labelledby={plannersId}>
          <h2 id={plannersId} className="kore-admin-search__group">
            {t('shell.search.planners')}
          </h2>
          <ul>
            {results.planners.map((planner) => (
              <li key={planner.id}>
                <Link
                  className="kore-admin-search__result"
                  to={paths.adminPlanner.replace(':id', planner.id)}
                  onClick={onChoose}
                >
                  <span className="kore-admin-search__name">
                    {shownName(planner)}
                    {planner.status !== 'active' && (
                      <Badge tone={planner.status === 'blocked' ? 'danger' : 'neutral'}>
                        {t(`shell.search.status.${planner.status}`)}
                      </Badge>
                    )}
                  </span>
                  <span className="kore-admin-search__description">{planner.email}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** O que o leitor de tela ouve da busca (415(2)). */
function Announcement({ search }: { search: ReturnType<typeof useSearch> }) {
  const { t } = useTranslation('admin');
  const { t: tAccess } = useTranslation('access');
  const { active, results, failed, query } = search;
  const text = !active
    ? ''
    : failed
      ? `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`
      : !results
        ? t('shell.search.loading')
        : results.total === 0
          ? t('weddings.referrer.noResults', { query })
          : t('shell.search.count', { count: results.total });
  return (
    <p role="status" className="kore-admin-search__sr-only">
      {text}
    </p>
  );
}

/** O campo da Topbar (tablet e computador), com os resultados num quadro abaixo dele. */
export function GlobalSearch() {
  const { t } = useTranslation('admin');
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const search = useSearch(draft);
  const location = useLocation();
  const [seen, setSeen] = useState(location.key);
  // Trocou de tela (um resultado, o menu, o Voltar): o quadro fecha e o campo esvazia.
  if (seen !== location.key) {
    setSeen(location.key);
    setDraft('');
    setOpen(false);
  }
  const expanded = open && search.active;
  const field = useRef<HTMLInputElement>(null);
  return (
    <form
      role="search"
      className="kore-admin-search kore-admin-shell__search"
      onSubmit={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          event.preventDefault();
          // O campo é o que está à vista na largura de agora.
          field.current?.focus();
          setOpen(false);
          return;
        }
        moveFocus({ event, field: field.current });
      }}
      // Sair do campo e dos resultados fecha o quadro.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      {/* O placeholder encurta onde o inteiro não cabe: um campo por largura, o mesmo texto. */}
      {(['wide', 'short'] as const).map((size) => (
        <Input
          key={size}
          type="search"
          className={`kore-admin-shell__search-${size}`}
          aria-label={t('shell.search.label')}
          placeholder={t(
            size === 'wide' ? 'shell.search.placeholder' : 'shell.search.placeholderShort',
          )}
          autoComplete="off"
          spellCheck={false}
          maxLength={SEARCH_MAX}
          value={draft}
          onFocus={(event) => {
            field.current = event.target;
            setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setDraft(event.target.value);
            setOpen(true);
          }}
        />
      ))}
      {expanded && (
        // Sem isto, o clique fora de um link tira o foco do campo e fecha o quadro.
        <div
          className="kore-admin-search__panel"
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
        >
          <Results search={search} onChoose={() => setOpen(false)} />
        </div>
      )}
      <Announcement search={expanded ? search : { ...search, active: false }} />
    </form>
  );
}

/** No celular: o botão da Topbar abre a busca em tela cheia, com o "Fechar busca". */
export function MobileSearch() {
  const { t } = useTranslation('admin');
  const [open, setOpen] = useState(false);
  return (
    <RadixDialog.Root open={open} onOpenChange={setOpen}>
      <RadixDialog.Trigger asChild>
        <IconButton
          icon={<Search size={20} strokeWidth={1.75} />}
          label={t('shell.search.label')}
        />
      </RadixDialog.Trigger>
      <RadixDialog.Portal>
        <RadixDialog.Content className="kore-admin-search__screen" aria-describedby={undefined}>
          <RadixDialog.Title className="kore-admin-search__sr-only">
            {t('shell.search.mobile')}
          </RadixDialog.Title>
          <MobileSearchScreen onClose={() => setOpen(false)} />
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

function MobileSearchScreen({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('admin');
  const [draft, setDraft] = useState('');
  const search = useSearch(draft);
  return (
    <form
      role="search"
      className="kore-admin-search__form"
      onSubmit={(event) => event.preventDefault()}
      onKeyDown={(event) => moveFocus({ event, field: event.currentTarget.querySelector('input') })}
    >
      <div className="kore-admin-search__bar">
        <Input
          type="search"
          aria-label={t('shell.search.mobile')}
          placeholder={t('shell.search.mobile')}
          autoComplete="off"
          spellCheck={false}
          maxLength={SEARCH_MAX}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          autoFocus
        />
        <IconButton
          icon={<X size={20} strokeWidth={1.75} />}
          label={t('shell.search.close')}
          onClick={onClose}
        />
      </div>
      {search.active && (
        <div className="kore-admin-search__screen-results">
          <Results search={search} onChoose={onClose} />
        </div>
      )}
      <Announcement search={search} />
    </form>
  );
}
