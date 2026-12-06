import { Button } from '@kore-io/design';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { NO_DATA } from '../wedding/wedding-texts';
import { LogAction } from './log-action';
import { logActor } from './log-actor';
import { coupleOf, logDetails, reasonOf, whenOf, whoInOneText, type LogEntry } from './log-texts';

/**
 * A tabela do Log (Backoffice - acesso RN06 e RN11; Voz, páginas 07 e 17): cartões até 1279.
 * Cada registro tem o "Ver mais", que abre a linha com o motivo inteiro, legível sem hover
 * (415(6) e (7)). Na lista geral, a coluna Casamento; na aba do detalhe, o IP.
 */
export function LogTable({
  label,
  entries,
  variant,
}: {
  label: string;
  entries: LogEntry[];
  variant: 'application' | 'wedding';
}) {
  const { t } = useTranslation('admin');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const all = variant === 'application';
  const header = {
    when: t('log.columns.when'),
    who: t('log.columns.who'),
    action: t('log.columns.action'),
    wedding: t('log.columns.wedding'),
    detail: t('log.columns.detail'),
    ip: t('log.columns.ip'),
  };
  const columns = [
    { id: 'when', header: header.when, size: { minRem: 9, maxPx: 168 } },
    { id: 'who', header: header.who },
    { id: 'action', header: header.action },
    ...(all ? [{ id: 'wedding', header: header.wedding }] : []),
    { id: 'detail', header: header.detail },
    ...(all ? [] : [{ id: 'ip', header: header.ip, size: { minRem: 6, maxPx: 112 } }]),
    {
      id: 'more',
      header: t('weddings.columns.actions'),
      size: { minRem: 6, maxPx: 104 },
      hideHeader: true,
      actions: true,
    },
  ];
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <DataTable label={label} columns={columns} wide className="kore-admin-log__table">
      {entries.map((entry) => (
        <Row
          key={entry.id}
          entry={entry}
          header={header}
          all={all}
          open={open.has(entry.id)}
          onToggle={() => toggle(entry.id)}
        />
      ))}
    </DataTable>
  );
}

function Row({
  entry,
  header,
  all,
  open,
  onToggle,
}: {
  entry: LogEntry;
  header: Record<'when' | 'who' | 'action' | 'wedding' | 'detail' | 'ip', string>;
  all: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation('admin');
  const detailsId = useId();
  const who = logActor({ actor: entry.actor, actorKind: entry.actorKind, t });
  const reason = reasonOf({ entry, t });
  const when = whenOf({ at: entry.createdAt, t });
  const couple = coupleOf({ entry, t });
  // Na lista geral o cartão é "quem · data" e "casamento · detalhe" (Voz).
  const cardOnly = all ? 'kore-admin-log__table-only' : '';
  return (
    <DataTableRow
      details={
        open ? (
          <dl id={detailsId} className="kore-admin-log__expanded">
            {logDetails({ entry, t }).map((item) => (
              <div key={item.label} className="kore-admin-log__expanded-item">
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null
      }
    >
      <DataTableCell label={header.when} className={cardOnly}>
        {when}
      </DataTableCell>
      <DataTableCell
        label={header.who}
        {...(all && {
          cardText: t('log.card.who', { who: whoInOneText({ entry, t }), when }),
        })}
      >
        <span className="kore-admin-log__who">
          <span>{who.name ?? NO_DATA}</span>
          {who.role && <span className="kore-admin-log__role">{who.role}</span>}
        </span>
      </DataTableCell>
      <DataTableCell primary>
        <LogAction action={entry.action} />
      </DataTableCell>
      {all && (
        <DataTableCell
          label={header.wedding}
          className="kore-admin-log__summary"
          cardText={[couple, reason].filter(Boolean).join(' · ') || NO_DATA}
        >
          {couple}
        </DataTableCell>
      )}
      <DataTableCell label={header.detail} className={cardOnly}>
        {reason && (
          <span className="kore-admin-log__detail" title={reason}>
            {reason}
          </span>
        )}
      </DataTableCell>
      {!all && (
        <DataTableCell label={header.ip}>
          {entry.ipHashShort && `#${entry.ipHashShort}`}
        </DataTableCell>
      )}
      <DataTableCell actions>
        <Button
          variant="ghost"
          aria-expanded={open}
          {...(open && { 'aria-controls': detailsId })}
          onClick={onToggle}
        >
          {open ? t('log.less') : t('log.more')}
        </Button>
      </DataTableCell>
    </DataTableRow>
  );
}
