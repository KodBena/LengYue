/**
 * frontend/src/components/charts/distribution-chart-projection.ts
 *
 * Pure, discriminated histogram/KDE projection for DistributionChart. It
 * delegates numerical algorithms to lib/distributions and retains the
 * selected variant in the output type.
 *
 * License: Public Domain (The Unlicense)
 */
import {
  histogram,
  kde,
  type HistogramBin,
  type HistogramOptions,
  type KdeOptions,
  type KdePoint,
} from '../../lib/distributions';
import type { DistributionSeries } from '../../types/charts';

export interface HistogramDistributionProjectionInput {
  readonly variant: 'histogram';
  readonly series: readonly DistributionSeries[];
  readonly histogramOptions?: HistogramOptions;
}

export interface KdeDistributionProjectionInput {
  readonly variant: 'kde';
  readonly series: readonly DistributionSeries[];
  readonly kdeOptions?: KdeOptions;
  readonly showUncertainty?: boolean;
}

export type DistributionChartProjectionInput =
  | HistogramDistributionProjectionInput
  | KdeDistributionProjectionInput;

export interface HistogramDistributionProjection {
  readonly variant: 'histogram';
  readonly series: readonly {
    readonly meta: DistributionSeries;
    readonly bins: HistogramBin[];
  }[];
}

export interface KdeDistributionProjection {
  readonly variant: 'kde';
  readonly series: readonly {
    readonly meta: DistributionSeries;
    readonly points: KdePoint[];
  }[];
}

/** The variant discriminator is retained all the way to option construction. */
export type DistributionChartProjection =
  | HistogramDistributionProjection
  | KdeDistributionProjection;

/**
 * Project source samples once. The result cannot contain histogram bins in a
 * KDE branch or KDE points in a histogram branch; consumers narrow by variant.
 */
export function projectDistributionChart(
  input: DistributionChartProjectionInput,
): DistributionChartProjection {
  if (input.variant === 'kde') {
    return {
      variant: 'kde',
      series: input.series.map(meta => ({
        meta,
        points: kde(meta.samples, {
          ...input.kdeOptions,
          // The component prop remains authoritative, as it was before extraction.
          withBand: input.showUncertainty,
        }),
      })),
    };
  }

  return {
    variant: 'histogram',
    series: input.series.map(meta => ({
      meta,
      bins: histogram(meta.samples, input.histogramOptions),
    })),
  };
}
