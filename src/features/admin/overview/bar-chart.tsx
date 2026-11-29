/** Um mês do gráfico: o rótulo do eixo, a dica e um valor por série (nulo: sem dado). */
export interface BarColumn {
  month: string;
  axis: string;
  tip: string;
  values: (number | null)[];
  /** O mês ainda em andamento: as barras dele são claras, com contorno. */
  inProgress?: boolean;
}

/** As cores das séries: `muted` é a dos criados; `main`, a primária escura. */
export type BarSeries = 'muted' | 'main';

const HEIGHT = 160;
/** A base das barras; abaixo dela, os meses. */
const BASELINE = 136;
/** A barra de um valor pequeno ainda aparece. */
const MIN_BAR = 2;

/**
 * As barras dos 12 meses em SVG simples, sem biblioteca (decisão 316(10)). A largura segue a
 * do cartão (em %), com a altura e o texto fixos. O nome acessível fica no SVG; os valores,
 * para o leitor de tela, na tabela de quem usa; a dica de cada mês aparece com o mouse.
 */
export function BarChart({
  label,
  columns,
  series,
  max,
}: {
  label: string;
  columns: BarColumn[];
  series: BarSeries[];
  max: number;
}) {
  const column = 100 / columns.length;
  const bar = (column * (series.length > 1 ? 0.72 : 0.48)) / series.length;
  const percent = (value: number) => `${value}%`;
  const barHeight = (value: number | null) =>
    value === null || value <= 0 || max <= 0
      ? 0
      : Math.max(MIN_BAR, (Math.min(value, max) / max) * BASELINE);

  return (
    <svg
      className="kore-admin-chart__plot"
      role="img"
      aria-label={label}
      width="100%"
      height={HEIGHT}
    >
      {columns.map((item, index) => (
        <g key={item.month} className="kore-admin-chart__column">
          <title>{item.tip}</title>
          {/* A área do mês inteiro, para a dica aparecer também sobre uma barra baixa. */}
          <rect
            className="kore-admin-chart__hit"
            x={percent(index * column)}
            y={0}
            width={percent(column)}
            height={HEIGHT}
          />
          {series.map((kind, position) => {
            const height = barHeight(item.values[position] ?? null);
            if (height === 0) return null;
            return (
              <rect
                key={kind}
                className={`kore-admin-chart__bar kore-admin-chart__bar--${kind}${
                  item.inProgress ? ' kore-admin-chart__bar--progress' : ''
                }`}
                x={percent(index * column + (column - bar * series.length) / 2 + position * bar)}
                y={BASELINE - height}
                width={percent(bar)}
                height={height}
              />
            );
          })}
          <text
            className="kore-admin-chart__axis"
            x={percent((index + 0.5) * column)}
            y={HEIGHT - 6}
            textAnchor="middle"
          >
            {item.axis}
          </text>
        </g>
      ))}
      <line
        className="kore-admin-chart__baseline"
        x1="0"
        x2="100%"
        y1={BASELINE + 0.5}
        y2={BASELINE + 0.5}
      />
    </svg>
  );
}
