/**
 * src/composables/chrome/lyt-program-validation-walk.ts
 *
 * One structural walk over the generated LYT tree. This checks only
 * runtime representation invariants; grammar and LYT laws remain upstream.
 *
 * License: Public Domain (The Unlicense)
 */
import type {
  LytExclusiveNode,
  LytNodeData,
  LytProgram,
  LytSplitNode,
} from '../../state/lyt-layout-types';
import type { LytProgramIssue } from './lyt-program-validation';
import {
  addIssue,
  isAxis,
  isIdentifier,
  registerChildPath,
  registerWidget,
  validateDemotion,
  validateGap,
  validateTrack,
} from './lyt-program-validation-rules';

function validateExclusive(
  node: LytExclusiveNode,
  path: string,
  paths: Map<string, string>,
  widgets: Map<string, string>,
  issues: LytProgramIssue[],
): void {
  registerWidget(node.widget, path, widgets, issues);
  validateDemotion(node.demote, path, issues);
  if (node.children.length === 0) {
    addIssue(issues, 'invalid-exclusive-children', path, 'An Exclusive node must contain at least one tab child.');
    return;
  }

  const tabIds = new Set<string>();
  for (const child of node.children) {
    registerChildPath(child.path, path, paths, issues);
    if (!isIdentifier(child.tabId) || !isIdentifier(child.tabLabelKey)) {
      addIssue(issues, 'invalid-tab', child.path, 'Exclusive tab identity and label key must both be non-empty identifiers.');
    }
    if (tabIds.has(child.tabId)) {
      addIssue(issues, 'duplicate-tab-id', child.path, 'Exclusive tab id ' + JSON.stringify(child.tabId) + ' is duplicated.');
    }
    tabIds.add(child.tabId);
    validateNode(child.node, child.path, paths, widgets, issues);
  }

  if (!tabIds.has(node.defaultTabId)) {
    addIssue(
      issues,
      'invalid-default-tab',
      path,
      'Default tab ' + JSON.stringify(node.defaultTabId) + ' does not name a child tab.',
    );
  }
}

function validateSplit(
  node: LytSplitNode,
  path: string,
  paths: Map<string, string>,
  widgets: Map<string, string>,
  issues: LytProgramIssue[],
): void {
  if (!isAxis(node.axis)) addIssue(issues, 'invalid-axis', path, 'Split axis must be h or v.');
  validateGap(node.gapPx, path, issues);
  if (node.children.length === 0) {
    addIssue(issues, 'invalid-split-children', path, 'A Split node must contain at least one child.');
  }

  for (const child of node.children) {
    registerChildPath(child.path, path, paths, issues);
    if (typeof child.presenceDefaultVisible !== 'boolean') {
      addIssue(
        issues,
        'invalid-presence',
        child.path,
        'Every Split child must carry its compiled boolean presence default.',
      );
    }
    validateTrack(child.track, child.path, issues);
    validateNode(child.node, child.path, paths, widgets, issues);
  }
}

function validateNode(
  node: LytNodeData,
  path: string,
  paths: Map<string, string>,
  widgets: Map<string, string>,
  issues: LytProgramIssue[],
): void {
  switch (node.kind) {
    case 'leaf':
      registerWidget(node.widget, path, widgets, issues);
      if (!isAxis(node.orientation)) addIssue(issues, 'invalid-orientation', path, 'Leaf orientation must be h or v.');
      if (node.aspect !== null && (!Number.isFinite(node.aspect) || node.aspect <= 0)) {
        addIssue(issues, 'invalid-aspect', path, 'Aspect ratio must be a finite, positive number when present.');
      }
      validateDemotion(node.demote, path, issues);
      return;
    case 'blackbox':
      registerWidget(node.widget, path, widgets, issues);
      validateDemotion(node.demote, path, issues);
      return;
    case 'split':
      validateSplit(node, path, paths, widgets, issues);
      return;
    case 'exclusive':
      validateExclusive(node, path, paths, widgets, issues);
      return;
    default: {
      const unhandledNode: never = node;
      addIssue(issues, 'invalid-node', path, 'Unsupported LYT node kind: ' + JSON.stringify(unhandledNode));
    }
  }
}

export function collectLytProgramIssues(program: LytProgram): LytProgramIssue[] {
  const issues: LytProgramIssue[] = [];
  if (!isIdentifier(program.classId)) {
    addIssue(issues, 'invalid-class-id', 'classId', 'Program class id must be a non-empty identifier.');
  }

  const paths = new Map<string, string>();
  const widgets = new Map<string, string>();
  if (program.root.kind !== 'split') {
    addIssue(issues, 'invalid-root', 'root', 'The LYT program root must be a Split node.');
  } else {
    validateSplit(program.root, '', paths, widgets, issues);
  }
  return issues;
}
