/**
 * tests/unit/charts/distribution-chart-options.test.ts
 *
 * Typed projection and visual-option contracts for DistributionChart.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  buildDistributionChartOption,
  getDistributionChartStructureSignature,
} from '../../../src/components/charts/distribution-chart-options';
import { projectDistributionChart } from '../../../src/components/charts/distribution-chart-projection';
import { histogram } from '../../../src/lib/distributions';

const THEME = {
  text: '#111111',
  surface: '#222222',
  border: '#333333',
  grid: '#444444',
};

const COHORT = {
  name: 'cohort',
  samples: [1, 2, 3, 4],
  color: '#123',
};

function optionSeries(option: ReturnType<typeof buildDistributionChartOption>) {
  const series = option.series;
  if (!Array.isArray(series)) throw new Error('DistributionChart must build a series array');
  return series;
}

describe('DistributionChart projection', () => {
  it('keeps histogram bins in the histogram branch and delegates binning unchanged', () => {
    const options = { integer: true, binWidth: 1 };
    const projection = projectDistributionChart({
      variant: 'histogram',
      series: [COHORT],
      histogramOptions: options,
    });

    expect(projection.variant).toBe('histogram');
    if (projection.variant !== 'histogram') throw new Error('Expected histogram projection');
    expect(projection.series[0]?.meta).toBe(COHORT);
    expect(projection.series[0]?.bins).toEqual(histogram(COHORT.samples, options));
  });

  it('keeps KDE points in the KDE branch and makes uncertainty an explicit projection choice', () => {
    const projection = projectDistributionChart({
      variant: 'kde',
      series: [COHORT],
      kdeOptions: { bandwidth: 1, resolution: 5 },
      showUncertainty: true,
    });

    expect(projection.variant).toBe('kde');
    if (projection.variant !== 'kde') throw new Error('Expected KDE projection');
    expect(projection.series[0]?.points).toHaveLength(5);
    expect(projection.series[0]?.points.every(point =>
      point.lower !== undefined && point.upper !== undefined,
    )).toBe(true);
    expect(getDistributionChartStructureSignature(projection)).toBe(
      'cohort:line|cohort:line|cohort:line',
    );
  });

  it('does not inherit a KDE option band when the component opt-in is false', () => {
    const projection = projectDistributionChart({
      variant: 'kde',
      series: [COHORT],
      kdeOptions: { bandwidth: 1, resolution: 3, withBand: true },
      showUncertainty: false,
    });

    if (projection.variant !== 'kde') throw new Error('Expected KDE projection');
    expect(projection.series[0]?.points.every(point => point.lower === undefined)).toBe(true);
    expect(getDistributionChartStructureSignature(projection)).toBe('cohort:line');
  });

  it('does not invent a confidence band for a singleton KDE spike', () => {
    const projection = projectDistributionChart({
      variant: 'kde',
      series: [{ ...COHORT, samples: [2] }],
      showUncertainty: true,
    });

    if (projection.variant !== 'kde') throw new Error('Expected KDE projection');
    expect(projection.series[0]?.points).toEqual([{ x: 2, density: 1 }]);
    const option = buildDistributionChartOption({ projection, theme: THEME });
    expect(optionSeries(option)).toHaveLength(1);
  });
});

describe('DistributionChart ECharts options', () => {
  it('preserves overlapping histogram bars, legend uniqueness, labels, and alpha conversion', () => {
    const projection = projectDistributionChart({
      variant: 'histogram',
      series: [
        COHORT,
        { name: 'rgba', samples: [1, 2], color: 'rgba(1, 2, 3, 0.1)' },
        { name: 'rgb', samples: [1, 2], color: 'rgb(4, 5, 6)' },
        { name: 'unknown', samples: [1, 2], color: 'currentColor' },
      ],
      histogramOptions: { integer: true, binWidth: 1 },
    });
    const option = buildDistributionChartOption({
      projection,
      xAxisLabel: 'move gap',
      theme: THEME,
    });
    const series = optionSeries(option);

    expect(option.legend).toMatchObject({
      data: ['cohort', 'rgba', 'rgb', 'unknown'],
      icon: 'roundRect',
      textStyle: { color: THEME.text, fontSize: 10 },
    });
    expect(option.tooltip).toMatchObject({
      axisPointer: { type: 'shadow' },
      backgroundColor: THEME.surface,
      borderColor: THEME.border,
    });
    expect(option.xAxis).toMatchObject({ name: 'move gap', type: 'value' });
    expect(option.yAxis).toMatchObject({ name: 'count', type: 'value' });
    expect(series).toMatchObject([
      {
        name: 'cohort',
        type: 'bar',
        barGap: '-100%',
        barWidth: '90%',
        z: 5,
        itemStyle: {
          color: 'rgba(17, 34, 51, 0.45)',
          borderColor: '#123',
          borderWidth: 1,
        },
        data: [[1.5, 1], [2.5, 1], [3.5, 1], [4.5, 1]],
      },
      { name: 'rgba', itemStyle: { color: 'rgba(1, 2, 3, 0.45)' }, z: 6 },
      { name: 'rgb', itemStyle: { color: 'rgba(4, 5, 6, 0.45)' }, z: 7 },
      { name: 'unknown', itemStyle: { color: 'currentColor' }, z: 8 },
    ]);
  });

  it('keeps KDE lower/upper bounds grouped under the cohort legend and the density curve above them', () => {
    const projection = projectDistributionChart({
      variant: 'kde',
      series: [{ ...COHORT, color: 'rgb(10, 20, 30)' }],
      kdeOptions: { bandwidth: 1, resolution: 4 },
      showUncertainty: true,
    });
    const option = buildDistributionChartOption({
      projection,
      xAxisLabel: 'score',
      theme: THEME,
    });
    const series = optionSeries(option);

    expect(option.tooltip).toMatchObject({ axisPointer: { type: 'line' } });
    expect(option.yAxis).toMatchObject({ name: 'density' });
    expect(series).toHaveLength(3);
    expect(series).toMatchObject([
      {
        name: 'cohort',
        type: 'line',
        lineStyle: { width: 1, color: 'rgb(10, 20, 30)', type: 'dashed', opacity: 0.5 },
        z: 8,
      },
      {
        name: 'cohort',
        type: 'line',
        lineStyle: { width: 1, color: 'rgb(10, 20, 30)', type: 'dashed', opacity: 0.5 },
        z: 8,
      },
      {
        name: 'cohort',
        type: 'line',
        smooth: false,
        symbol: 'none',
        lineStyle: { width: 2, color: 'rgb(10, 20, 30)' },
        areaStyle: { color: 'rgba(10, 20, 30, 0.18)' },
        z: 10,
      },
    ]);
  });

  it('uses the single-curve structure signature when the KDE has no uncertainty points', () => {
    const projection = projectDistributionChart({
      variant: 'kde',
      series: [{ ...COHORT, samples: [2] }],
      showUncertainty: true,
    });
    expect(getDistributionChartStructureSignature(projection)).toBe('cohort:line');
  });
});
