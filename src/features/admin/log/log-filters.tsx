import { deletedAccountText } from '../../../shared/deleted-account';
import { DateField, Select } from '@kore-io/design';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useAdminInsightsControllerLogActorsV1,
  useAdminInsightsControllerSearchV1,
} from '../../../shared/api/generated/admin/admin';
import { FormField } from '../../../shared/components/form-field';
import { SearchFilter, type ChosenOption } from '../filters/search-filter';
import type { StaffRole } from '../layout/admin-layout';
import { isDay } from '../weddings/weddings-params';
import { ACTION_GROUPS, logActionOptions } from './log-actions';
import { isPeriodInverted, type LogView } from './log-params';

/** A opção do filtro Usuário que não é uma pessoa: o sistema (415(3)). */
export const SYSTEM_ACTOR = 'system';

/** Os nomes dos escolhidos, que o endereço não leva. */
export interface LogNames {
  user?: ChosenOption | undefined;
  wedding?: ChosenOption | undefined;
}

/** A busca do Backoffice devolve até 10 casamentos, sem o total (422(2)). */
const WEDDING_RESULTS_CAP = 10;

/** Os casamentos pela busca do Backoffice (415(4)). */
function useWeddingResults({ q, enabled }: { q: string; enabled: boolean }) {
  const search = useAdminInsightsControllerSearchV1({ q }, { query: { enabled } });
  return {
    results: search.data && {
      total: search.data.weddings.length,
      options: search.data.weddings.map((wedding) => ({
        id: wedding.id,
        label: wedding.coupleNames,
        ...(wedding.slug && { description: wedding.slug }),
      })),
    },
    isError: search.isError,
  };
}

/** Quem agiu nas linhas que o papel vê (415(3)). */
function useActorResults({ q, enabled }: { q: string; enabled: boolean }) {
  const search = useAdminInsightsControllerLogActorsV1({ q }, { query: { enabled } });
  const items = search.data?.items ?? [];
  const deleted = items.filter((actor) => actor.accountDeleted);
  /** Sem nome nem e-mail, as contas excluídas se distinguem pelo número (Conta RN11). */
  const label = (actor: (typeof items)[number]) => {
    if (!actor.accountDeleted) return actor.name ?? actor.email ?? '';
    if (deleted.length === 1) return deletedAccountText();
    return `${deletedAccountText()} · ${deleted.indexOf(actor) + 1}`;
  };
  return {
    results: search.data && {
      total: search.data.total,
      options: items.map((actor) => ({
        id: actor.userId,
        label: label(actor),
        description: actor.email ?? '',
      })),
    },
    isError: search.isError,
  };
}

/** Os filtros do Log (Backoffice - acesso RN11; decisões 340(7) e 415(3) a (5)). */
export function LogFilters({
  role,
  view,
  names,
  onChange,
}: {
  role: StaffRole;
  view: LogView;
  names: LogNames;
  onChange: (patch: Partial<LogView>, names?: LogNames) => void;
}) {
  const { t } = useTranslation('admin');
  const hintId = useId();
  const options = logActionOptions(role);
  const label = (code: string) => t(`logActions.${code}` as 'logActions.wedding.blocked');
  const system = { id: SYSTEM_ACTOR, label: t('log.system.full') };
  return (
    <div className="kore-admin-log__filters">
      <FormField label={t('log.filters.action')}>
        {({ id }) => (
          <Select
            id={id}
            value={view.action ?? ''}
            onChange={(event) => onChange({ action: event.target.value || undefined })}
          >
            <option value="">{t('weddings.filters.all')}</option>
            {ACTION_GROUPS.map((group) => {
              const grouped = options
                .filter((option) => option.group === group)
                .map(({ code }) => ({ code, label: label(code) }))
                .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
              return grouped.length === 0 ? null : (
                <optgroup key={group} label={t(`log.filters.groups.${group}`)}>
                  {grouped.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </Select>
        )}
      </FormField>
      <SearchFilter
        label={t('log.filters.user')}
        selected={view.system ? { id: system.id, name: system.label } : names.user}
        onSelect={(chosen) =>
          chosen?.id === SYSTEM_ACTOR
            ? onChange({ system: true, userId: undefined }, { user: undefined })
            : onChange({ system: undefined, userId: chosen?.id }, { user: chosen })
        }
        useResults={useActorResults}
        fixedOptions={[system]}
        texts={{
          hint: t('weddings.referrer.hint'),
          loading: t('log.filters.users.loading'),
          noResults: (query) => t('weddings.referrer.noResults', { query }),
          count: (count) => t('log.filters.users.count', { count }),
          cut: ({ total, shown }) =>
            total > shown ? t('log.filters.users.cut', { shown, total }) : undefined,
        }}
      />
      <SearchFilter
        label={t('log.filters.wedding')}
        selected={names.wedding}
        onSelect={(chosen) => onChange({ weddingId: chosen?.id }, { wedding: chosen })}
        useResults={useWeddingResults}
        texts={{
          hint: t('log.filters.weddings.hint'),
          loading: t('weddings.loading'),
          noResults: (query) => t('weddings.referrer.noResults', { query }),
          count: (count) => t('weddings.count', { count }),
          cut: ({ shown }) =>
            shown >= WEDDING_RESULTS_CAP ? t('log.filters.weddings.cut') : undefined,
        }}
      />
      <fieldset className="kore-admin-log__period">
        <legend className="kore-admin-log__sr-only">{t('log.filters.period')}</legend>
        <DayFilter
          label={t('log.filters.from')}
          describedBy={hintId}
          applied={view.from ?? ''}
          error={isPeriodInverted(view) ? t('log.filters.periodOrder') : undefined}
          onApply={(day) => onChange({ from: day || undefined })}
        />
        <DayFilter
          label={t('log.filters.to')}
          describedBy={hintId}
          applied={view.to ?? ''}
          onApply={(day) => onChange({ to: day || undefined })}
        />
        <p id={hintId} className="kore-admin-log__period-hint">
          {t('log.filters.periodHint')}
        </p>
      </fieldset>
    </div>
  );
}

/** O campo guarda o que se digita, e só um dia inteiro (ou o campo vazio) filtra a lista. */
function DayFilter({
  label,
  describedBy,
  applied,
  error,
  onApply,
}: {
  label: string;
  describedBy: string;
  applied: string;
  error?: string | undefined;
  onApply: (day: string) => void;
}) {
  const [draft, setDraft] = useState(applied);
  const [seen, setSeen] = useState(applied);
  // O filtro mudou por fora (o Limpar filtros, o Voltar do navegador): o campo acompanha.
  if (seen !== applied) {
    setSeen(applied);
    setDraft(applied);
  }
  return (
    <FormField label={label} {...(error && { hint: error, hintTone: 'danger' as const })}>
      {({ id, describedBy: errorId, invalid }) => (
        <DateField
          id={id}
          invalid={invalid}
          aria-describedby={errorId ? `${errorId} ${describedBy}` : describedBy}
          value={draft}
          onChange={(event) => {
            const value = event.target.value;
            setDraft(value);
            if (value === '' || isDay(value)) onApply(value);
          }}
        />
      )}
    </FormField>
  );
}
