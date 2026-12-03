/**
 * Directed-graph checks for issue blocker dependencies.
 */

import type { Issue } from './types.js';

type DependencyAdjacency = ReadonlyMap<string, readonly string[]>;

interface TraversalFrame {
  node: string;
  nextNeighbor: number;
}

/**
 * Find one representative closed path for every cyclic dependency component.
 *
 * A stored `blocks` edge points from a blocker to its blocked issue. Returned paths
 * reverse that storage direction so they read like the CLI: each issue depends on the
 * next issue, and the final repeated ID closes the cycle.
 *
 * A bead closed as a duplicate also depends on its `duplicate_of` bead, since it
 * releases only through it (`blockerReleases`). A duplicate that blocks its own canonical
 * bead, directly or through other work, therefore appears as a cycle: nothing in it can
 * ever become ready.
 */
export function findDependencyCycles(issues: readonly Issue[]): string[][] {
  const adjacency = buildDependsOnAdjacency(issues);
  const components = stronglyConnectedComponents(adjacency);

  return components
    .filter((component) => isCyclicComponent(component, adjacency))
    .map((component) => representativeCycle(component, adjacency))
    .sort((left, right) => left[0]!.localeCompare(right[0]!));
}

function buildDependsOnAdjacency(issues: readonly Issue[]): DependencyAdjacency {
  const issueIds = new Set(issues.map((issue) => issue.id));
  const blockersByDependent = new Map<string, Set<string>>(
    issues.map((issue) => [issue.id, new Set<string>()]),
  );

  for (const blocker of issues) {
    for (const dependency of blocker.dependencies) {
      if (dependency.type !== 'blocks' || !issueIds.has(dependency.target)) {
        continue;
      }
      blockersByDependent.get(dependency.target)!.add(blocker.id);
    }
    if (
      blocker.status === 'closed' &&
      blocker.resolution === 'duplicate' &&
      blocker.duplicate_of &&
      issueIds.has(blocker.duplicate_of)
    ) {
      blockersByDependent.get(blocker.id)!.add(blocker.duplicate_of);
    }
  }

  return new Map(
    Array.from(blockersByDependent, ([issueId, blockers]) => [
      issueId,
      Array.from(blockers).sort(),
    ]),
  );
}

function stronglyConnectedComponents(adjacency: DependencyAdjacency): string[][] {
  const nodes = Array.from(adjacency.keys()).sort();
  const finishOrder = dependencyFinishOrder(nodes, adjacency);
  const reverseAdjacency = reverseEdges(nodes, adjacency);
  const assigned = new Set<string>();
  const components: string[][] = [];

  for (let index = finishOrder.length - 1; index >= 0; index -= 1) {
    const start = finishOrder[index]!;
    if (assigned.has(start)) {
      continue;
    }

    const component: string[] = [];
    const stack = [start];
    assigned.add(start);
    while (stack.length > 0) {
      const node = stack.pop()!;
      component.push(node);
      for (const neighbor of reverseAdjacency.get(node) ?? []) {
        if (!assigned.has(neighbor)) {
          assigned.add(neighbor);
          stack.push(neighbor);
        }
      }
    }
    components.push(component.sort());
  }

  return components;
}

function dependencyFinishOrder(nodes: readonly string[], adjacency: DependencyAdjacency): string[] {
  const visited = new Set<string>();
  const finishOrder: string[] = [];

  for (const start of nodes) {
    if (visited.has(start)) {
      continue;
    }

    visited.add(start);
    const stack: TraversalFrame[] = [{ node: start, nextNeighbor: 0 }];
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const neighbors = adjacency.get(frame.node) ?? [];
      const neighbor = neighbors[frame.nextNeighbor];
      if (neighbor === undefined) {
        finishOrder.push(frame.node);
        stack.pop();
        continue;
      }

      frame.nextNeighbor += 1;
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        stack.push({ node: neighbor, nextNeighbor: 0 });
      }
    }
  }

  return finishOrder;
}

function reverseEdges(
  nodes: readonly string[],
  adjacency: DependencyAdjacency,
): DependencyAdjacency {
  const reversed = new Map<string, string[]>(nodes.map((node) => [node, []]));
  for (const [source, targets] of adjacency) {
    for (const target of targets) {
      reversed.get(target)!.push(source);
    }
  }
  for (const sources of reversed.values()) {
    sources.sort();
  }
  return reversed;
}

function isCyclicComponent(component: readonly string[], adjacency: DependencyAdjacency): boolean {
  if (component.length > 1) {
    return true;
  }
  const node = component[0];
  return node !== undefined && (adjacency.get(node) ?? []).includes(node);
}

function representativeCycle(
  component: readonly string[],
  adjacency: DependencyAdjacency,
): string[] {
  const start = component[0]!;
  const members = new Set(component);
  const neighbors = (adjacency.get(start) ?? []).filter((neighbor) => members.has(neighbor));

  for (const neighbor of neighbors) {
    if (neighbor === start) {
      return [start, start];
    }
    const pathBack = findPath(neighbor, start, members, adjacency);
    if (pathBack !== null) {
      return [start, ...pathBack];
    }
  }

  throw new Error(`Cyclic dependency component has no closed path from ${start}`);
}

function findPath(
  start: string,
  target: string,
  members: ReadonlySet<string>,
  adjacency: DependencyAdjacency,
): string[] | null {
  const queue = [start];
  const previous = new Map<string, string | null>([[start, null]]);

  for (const node of queue) {
    if (node === target) {
      const path: string[] = [];
      let cursor: string | null = target;
      while (cursor !== null) {
        path.push(cursor);
        cursor = previous.get(cursor) ?? null;
      }
      return path.reverse();
    }

    for (const neighbor of adjacency.get(node) ?? []) {
      if (members.has(neighbor) && !previous.has(neighbor)) {
        previous.set(neighbor, node);
        queue.push(neighbor);
      }
    }
  }

  return null;
}

/**
 * Whether a bead acted on an outcome it depended on: started, finished, or produced an
 * outcome of its own that awaits review. Only such work is at risk when that outcome
 * goes away, and only past such work can the outcome have travelled further.
 */
export function movedOnOutcome(issue: Issue): boolean {
  return issue.status === 'in_progress' || issue.status === 'closed' || issue.review === 'pending';
}

/**
 * Beads closed as duplicates, keyed by the bead they duplicate. A duplicate releases its
 * dependents only through that bead (`blockerReleases`), so it stops releasing whenever
 * that bead does.
 */
export function duplicatesByCanonical(issues: Iterable<Issue>): Map<string, Issue[]> {
  const byCanonical = new Map<string, Issue[]>();
  for (const issue of issues) {
    if (issue.status === 'closed' && issue.resolution === 'duplicate' && issue.duplicate_of) {
      const list = byCanonical.get(issue.duplicate_of) ?? [];
      list.push(issue);
      byCanonical.set(issue.duplicate_of, list);
    }
  }
  return byCanonical;
}

/**
 * Work that may have been built on a blocker's outcome.
 *
 * When a blocker stops releasing (a rejected review, a reopen), everything it released
 * may have proceeded on an outcome that no longer stands. This walks `blocks` edges from
 * `blockerIds` transitively (a dependent of a dependent assumed the same answer) and
 * returns the reachable issues that moved on it ({@link movedOnOutcome}). Unmoved work is
 * not at risk; it simply blocks again, and the walk does not continue past it, since
 * anything beyond waited on it. A bead closed as a duplicate of a reached bead extends
 * it: its dependents are reached too, and it is not itself reported.
 *
 * Computed from existing edges rather than a stored record of which answer each
 * dependent assumed, which the review spec defers until something needs that
 * precision. The starting beads are never reported, and a cycle terminates.
 *
 * Ordered by internal id (chronological), so output is deterministic.
 */
export function dependentsAtRisk(issues: readonly Issue[], blockerIds: Iterable<string>): Issue[] {
  const issueById = new Map(issues.map((issue) => [issue.id, issue]));
  const duplicates = duplicatesByCanonical(issues);
  const starts = new Set(blockerIds);
  const visited = new Set<string>(starts);
  const queue = [...starts];
  const reached: Issue[] = [];

  for (const id of queue) {
    for (const duplicate of duplicates.get(id) ?? []) {
      if (!visited.has(duplicate.id)) {
        visited.add(duplicate.id);
        queue.push(duplicate.id);
      }
    }
    const current = issueById.get(id);
    for (const dependency of current?.dependencies ?? []) {
      if (dependency.type !== 'blocks' || visited.has(dependency.target)) {
        continue;
      }
      visited.add(dependency.target);
      const target = issueById.get(dependency.target);
      if (target !== undefined && movedOnOutcome(target)) {
        reached.push(target);
        queue.push(target.id);
      }
    }
  }

  return reached.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
