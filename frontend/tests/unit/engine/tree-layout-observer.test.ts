/**
 * Regression tests for the absent-observer execution contract.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  measureTreeLayoutPhase,
  type TreeLayoutMeasurementObserver,
  type TreeLayoutMeasurementPhase,
} from '../../../src/engine/tree-layout-observer';

describe('tree-layout optional observation boundary', () => {
  it('executes the operation directly without observer work when absent', () => {
    const operation = vi.fn(() => 42);
    expect(measureTreeLayoutPhase(undefined, 'visible-subtree-filter', operation)).toBe(42);
    expect(operation).toHaveBeenCalledOnce();
  });

  it('delegates exactly once to the registered observer and preserves its result', () => {
    const operation = vi.fn(() => 'layout-result');
    const measure = vi.fn(<T>(_phase: TreeLayoutMeasurementPhase, operation: () => T): T => operation());
    const observer: TreeLayoutMeasurementObserver = { measure };
    expect(measureTreeLayoutPhase(observer, 'tree-layout', operation)).toBe('layout-result');
    expect(measure).toHaveBeenCalledOnce();
    expect(measure).toHaveBeenCalledWith('tree-layout', operation);
    expect(operation).toHaveBeenCalledOnce();
  });

  it('preserves thrown operation failures while closing the observation interval', () => {
    const failure = new Error('layout refused');
    const operation = () => { throw failure; };
    const observer: TreeLayoutMeasurementObserver = {
      measure: <T>(_phase: TreeLayoutMeasurementPhase, operation: () => T): T => operation(),
    };
    expect(() => measureTreeLayoutPhase(observer, 'tree-layout', operation)).toThrow(failure);
  });
});
