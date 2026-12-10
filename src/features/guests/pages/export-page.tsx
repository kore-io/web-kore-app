import { Button, Checkbox, Radio, Select, useToast } from '@kore-io/design';
import { useMutation } from '@tanstack/react-query';
import { FileDown } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ExportControllerExportV1Who } from '../../../shared/api/generated/model';
import { usePartiesControllerListV1 } from '../../../shared/api/generated/parties/parties';
import { useTagsControllerListV1 } from '../../../shared/api/generated/tags/tags';
import { FormField } from '../../../shared/components/form-field';
import { downloadExport } from '../export-download';
import { useActiveWedding } from '../hooks/use-active-wedding';
import { useWriteLock } from '../../billing/lifecycle/blocked';
import { GUESTS_LOCK_ID } from '../guests-lock-id';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

type ListExportFormat = 'xlsx' | 'pdf';

/** As colunas na ordem do Penpot e do arquivo (RN04; F9 RN12: Mesa e Chegou ao fim, só no Excel). */
const COLUMNS = [
  'name',
  'party',
  'ageGroup',
  'dietaryRestriction',
  'rsvp',
  'phone',
  'tags',
  'table',
  'checkedIn',
] as const;
type Column = (typeof COLUMNS)[number];
const PDF_COLUMNS: readonly Column[] = [
  'name',
  'party',
  'ageGroup',
  'dietaryRestriction',
  'rsvp',
  'phone',
  'tags',
];
/** Telefone de contato, Tags, Mesa e Chegou vêm desmarcadas (RN04, RN05 e RN12; decisão 407(4)). */
const DEFAULT_COLUMNS: readonly Column[] = [
  'name',
  'party',
  'ageGroup',
  'dietaryRestriction',
  'rsvp',
];

/** Aba Exportar (Exportação de convidados, RN01 a RN13; decisões 212, 407(4), 459(8), 460 e 466). */
export function ExportPage() {
  const { weddingId } = useActiveWedding();
  if (!weddingId) return null;
  return <ExportForm weddingId={weddingId} />;
}

function ExportForm({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation('guests');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const doorListTitleId = useId();
  const doorListEmptyId = useId();
  // Os números de Todos e Confirmados vêm do resumo da lista (RN02): basta 1 grupo.
  const parties = usePartiesControllerListV1(weddingId, { limit: 1 });
  const tags = useTagsControllerListV1(weddingId);
  const summary = parties.data?.summary;
  const tagList = tags.data?.data ?? [];
  const firstTag = tagList.find((tag) => tag.guests > 0);

  const [format, setFormat] = useState<ListExportFormat>('xlsx');
  // Começa em Confirmados quando há confirmado; senão, em Todos (212(2)).
  const [chosenWho, setWho] = useState<ExportControllerExportV1Who | null>(null);
  const who: ExportControllerExportV1Who =
    chosenWho ?? ((summary?.confirmed ?? 0) > 0 ? 'confirmed' : 'all');
  const [chosenTag, setTag] = useState<string | null>(null);
  const tagId = chosenTag ?? firstTag?.id ?? null;
  const [columns, setColumns] = useState<readonly Column[]>(DEFAULT_COLUMNS);

  // No Ver como o casal, o Exportar leva os dados para fora: fica fechado, com o motivo
  // (Backoffice - acesso RN08). No bloqueio ele segue valendo (RN07 e RN13).
  const lock = useWriteLock();
  const support = lock.kind === 'support';
  const showGenericError = () =>
    showToast({
      tone: 'danger',
      message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
    });

  const download = useOneRequest(
    useMutation({
      mutationFn: downloadExport,
      onError: showGenericError,
    }),
  );
  const doorListDownload = useOneRequest(
    useMutation({
      mutationFn: downloadExport,
      onError: showGenericError,
    }),
  );

  const visibleColumns = format === 'xlsx' ? COLUMNS : PDF_COLUMNS;
  const activeColumns = visibleColumns.filter((column) => columns.includes(column));

  const count =
    who === 'all'
      ? (summary?.namedGuests ?? 0)
      : who === 'confirmed'
        ? (summary?.confirmed ?? 0)
        : (tagList.find((tag) => tag.id === tagId)?.guests ?? 0);
  const canExport =
    summary !== undefined &&
    activeColumns.length > 0 &&
    count > 0 &&
    (who !== 'tag' || tagId !== null) &&
    !download.isPending &&
    !support;

  const doorListCount = (summary?.confirmed ?? 0) + (summary?.pending ?? 0);
  const doorListEmpty = summary !== undefined && doorListCount === 0;
  const canDownloadDoorList =
    summary !== undefined && doorListCount > 0 && !doorListDownload.isPending && !support;
  const doorListDescribedBy = [
    support ? GUESTS_LOCK_ID : null,
    doorListEmpty ? doorListEmptyId : null,
  ]
    .filter((id): id is string => id !== null)
    .join(' ');

  function toggle(column: Column, checked: boolean) {
    setColumns((current) =>
      COLUMNS.filter((item) => (item === column ? checked : current.includes(item))),
    );
  }

  return (
    <div className="kore-export-stack">
      <form
        className="kore-export"
        onSubmit={(event) => {
          event.preventDefault();
          if (!canExport) return;
          download.mutate({
            weddingId,
            params: {
              format,
              who,
              columns: activeColumns.join(','),
              ...(who === 'tag' && tagId !== null && { tag: tagId }),
            },
          });
        }}
      >
        <fieldset className="kore-export__group">
          <legend className="kore-export__legend">{t('exportList.format')}</legend>
          <div className="kore-export__options">
            {(['xlsx', 'pdf'] as const).map((value) => (
              <Radio
                key={value}
                name="format"
                value={value}
                checked={format === value}
                onChange={() => setFormat(value)}
              >
                {t(`exportList.${value}`)}
              </Radio>
            ))}
          </div>
        </fieldset>

        <fieldset className="kore-export__group">
          <legend className="kore-export__legend">{t('exportList.who')}</legend>
          <div className="kore-export__options">
            <Radio name="who" value="all" checked={who === 'all'} onChange={() => setWho('all')}>
              {t('exportList.all', { count: summary?.namedGuests ?? 0 })}
            </Radio>
            <Radio
              name="who"
              value="confirmed"
              checked={who === 'confirmed'}
              disabled={(summary?.confirmed ?? 0) === 0}
              onChange={() => setWho('confirmed')}
            >
              {t('exportList.confirmed', { count: summary?.confirmed ?? 0 })}
            </Radio>
            <Radio
              name="who"
              value="tag"
              checked={who === 'tag'}
              disabled={firstTag === undefined}
              onChange={() => setWho('tag')}
            >
              {t('exportList.tag')}
            </Radio>
          </div>
          {who === 'tag' && (
            <div className="kore-export__tag">
              <FormField label={t('exportList.tagLabel')}>
                {({ id }) => (
                  <Select
                    id={id}
                    value={tagId ?? ''}
                    onChange={(event) => setTag(event.target.value)}
                  >
                    {tagList.map((tag) => (
                      <option key={tag.id} value={tag.id} disabled={tag.guests === 0}>
                        {t('exportList.tagOption', { name: tag.name, count: tag.guests })}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
            </div>
          )}
        </fieldset>

        <fieldset className="kore-export__group">
          <legend className="kore-export__legend">{t('exportList.columns')}</legend>
          <div className="kore-export__columns">
            {visibleColumns.map((column) => (
              <Checkbox
                key={column}
                checked={columns.includes(column)}
                onChange={(event) => toggle(column, event.target.checked)}
              >
                {t(`exportList.column.${column}`)}
              </Checkbox>
            ))}
          </div>
        </fieldset>

        {(summary?.confirmed ?? 0) > 0 && (
          <p className="kore-export__note">
            {t('exportList.buffet', { count: summary?.confirmed ?? 0 })}
          </p>
        )}

        <div className="kore-export__actions">
          <Button
            type="submit"
            disabled={!canExport}
            // O motivo já está no cabeçalho de Convidados.
            {...(support && { 'aria-describedby': GUESTS_LOCK_ID })}
          >
            {t('exportList.export', { count })}
          </Button>
        </div>
      </form>

      <section className="kore-export" aria-labelledby={doorListTitleId}>
        <div className="kore-export__door-header">
          <h2 id={doorListTitleId} className="kore-export__title">
            {t('exportList.doorList.title')}
          </h2>
          <p className="kore-export__description">{t('exportList.doorList.description')}</p>
        </div>
        {doorListEmpty && (
          <p id={doorListEmptyId} className="kore-export__note">
            {t('exportList.doorList.empty')}
          </p>
        )}
        <div className="kore-export__actions">
          <Button
            type="button"
            variant="secondary"
            disabled={!canDownloadDoorList}
            {...(doorListDescribedBy.length > 0 && { 'aria-describedby': doorListDescribedBy })}
            onClick={() => {
              if (!canDownloadDoorList) return;
              doorListDownload.mutate({
                weddingId,
                params: { format: 'door_list' },
              });
            }}
          >
            <FileDown aria-hidden="true" strokeWidth={1.75} />
            {t('exportList.doorList.action')}
          </Button>
        </div>
      </section>
    </div>
  );
}
