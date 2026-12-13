/**
 * The review intermission score is a visible, backend-derived aggregate.
 * The component presents the normalized threshold ratio and both operands
 * so users can inspect the exact discounted total.
 */
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';

import ReviewScoreSummary from '../../src/components/ReviewScoreSummary.vue';

describe('ReviewScoreSummary', () => {
  it('displays the normalized discounted score and effective total', () => {
    const wrapper = mount(ReviewScoreSummary, {
      props: {
        feedback: {
          finished: true,
          acc: 0.7,
          discounted: 1.4375,
          visitRatio: 1.4375 / 1.9375,
          nEff: 1.9375,
        },
      },
      global: {
        mocks: {
          $t: (key: string, values?: Record<string, string>) => {
            if (key === 'review.session.discountedScore') {
              return 'Aggregate discounted score';
            }
            if (key === 'review.session.discountedScoreValue' && values) {
              return `${values.ratio} (${values.discounted} / ${values.nEff})`;
            }
            return key;
          },
        },
      },
    });

    expect(wrapper.text()).toContain('Aggregate discounted score');
    expect(wrapper.text()).toContain('0.7419 (1.44 / 1.94)');
    expect(wrapper.text()).not.toContain('%');
  });
});
