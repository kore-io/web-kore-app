import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BarChart } from './bar-chart';

const heights = (values: number[]) => {
  const { container } = render(
    <BarChart
      label="Gráfico"
      series={['main']}
      max={100}
      columns={values.map((value, index) => ({
        month: String(index),
        axis: '',
        tip: '',
        values: [value],
      }))}
    />,
  );
  return [...container.querySelectorAll('.kore-admin-chart__bar')].map((bar) =>
    Number(bar.getAttribute('height')),
  );
};

describe('BarChart', () => {
  it('a barra não passa do topo, e o valor pequeno ainda aparece', () => {
    // A área das barras tem 136 px; a menor barra, 2 px.
    expect(heights([50, 100, 190, 0.1])).toEqual([68, 136, 136, 2]);
  });
});
