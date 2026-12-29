/**
 * Regression tests for the absent-observer execution contract.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  measureTreeLayoutPhase,
  measureTreeLayoutPhaseAsync,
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
    const observer: TreeLayoutMeasurementObserver = {
      measure,
      measureAsync: async <T>(_phase: TreeLayoutMeasurementPhase, operation: () => Promise<T>): Promise<T> => operation(),
    };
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
      measureAsync: async <T>(_phase: TreeLayoutMeasurementPhase, operation: () => Promise<T>): Promise<T> => operation(),
    };
    expect(() => measureTreeLayoutPhase(observer, 'tree-layout', operation)).toThrow(failure);
  });

  it('executes async hash-fill work directly when the observer is absent', async () => {
    const operation = vi.fn(async () => 19);
    await expect(measureTreeLayoutPhaseAsync(undefined, 'node-position-hash-fill', operation)).resolves.toBe(19);
    expect(operation).toHaveBeenCalledOnce();
  });

  it('observes complete async phases and preserves their result', async () => {
    const operation = vi.fn(async () => 'hash-fill-complete');
    const measureAsync = vi.fn(async <T>(_phase: TreeLayoutMeasurementPhase, run: () => Promise<T>): Promise<T> => run());
    const observer: TreeLayoutMeasurementObserver = {
      measure: <T>(_phase: TreeLayoutMeasurementPhase, run: () => T): T => run(),
      measureAsync,
    };
    await expect(measureTreeLayoutPhaseAsync(observer, 'node-position-hash-fill', operation)).resolves.toBe('hash-fill-complete');
    expect(measureAsync).toHaveBeenCalledOnce();
    expect(measureAsync).toHaveBeenCalledWith('node-position-hash-fill', operation);
    expect(operation).toHaveBeenCalledOnce();
  });
});
