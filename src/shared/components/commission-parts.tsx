import { useTranslation } from 'react-i18next';
import type { CommissionPartsResponse } from '../api/generated/model';
import { partsLines } from '../commission-parts';
import { formatCents } from '../money';

/**
 * As partes de uma comissão, abaixo do selo (decisões 524 e 526): uma informação por linha, com
 * o Disponível em destaque, que é o que a pessoa procura primeiro.
 */
export function CommissionParts({
  status,
  parts,
  day,
  late,
}: {
  status: string;
  parts: CommissionPartsResponse;
  /** O dia curto da próxima parte, no formato da tela. */
  day: (at: string) => string;
  /** O texto da parte atrasada, quando não é o de quem indica (o Admin tem o seu). */
  late?: string;
}) {
  const { t } = useTranslation('common');
  const lines = partsLines({ status, parts });
  if (lines.length === 0) return null;
  return (
    // `span` com o papel de lista: a célula da tabela é um `span`, e um `ul` não cabe nele.
    <span role="list" className="kore-commission-parts">
      {lines.map((line) => (
        <span
          key={line.key}
          role="listitem"
          className={
            line.key === 'available'
              ? 'kore-commission-parts__line kore-commission-parts__line--available'
              : 'kore-commission-parts__line'
          }
        >
          {'cents' in line
            ? t(`commissionParts.${line.key}`, { value: formatCents({ cents: line.cents }) })
            : line.key === 'late'
              ? (late ?? t('commissionParts.late'))
              : line.key === 'next'
                ? t('commissionParts.next', { date: day(line.at) })
                : line.key === 'progress'
                  ? t('commissionParts.progress', { count: line.count, total: line.total })
                  : t(`commissionParts.${line.key}`, { total: line.total })}
        </span>
      ))}
    </span>
  );
}
