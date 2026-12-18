export interface PathNode {
  readonly nodeId: string;
  readonly stopTimeS: number | null;
}

export type Path = readonly PathNode[];

export interface PathHistory {
  readonly saved: Path;
  readonly steps: readonly [Path, ...Path[]];
}

export function startPathHistory(saved: Path): PathHistory {
  return { saved, steps: [saved] };
}

export function currentPath(history: PathHistory): Path {
  return history.steps[history.steps.length - 1];
}

function samePath(first: Path, second: Path): boolean {
  return (
    first.length === second.length &&
    first.every(
      (node, index) =>
        node.nodeId === second[index].nodeId && node.stopTimeS === second[index].stopTimeS,
    )
  );
}

function pushStep(history: PathHistory, path: Path): PathHistory {
  return { ...history, steps: [...history.steps, path] };
}

export function addPathNode(history: PathHistory, node: PathNode): PathHistory {
  return pushStep(history, [...currentPath(history), node]);
}

export function canRemoveLastNode(history: PathHistory): boolean {
  return currentPath(history).length > 0;
}

export function removeLastNode(history: PathHistory): PathHistory {
  return canRemoveLastNode(history)
    ? pushStep(history, currentPath(history).slice(0, -1))
    : history;
}

export function canUndo(history: PathHistory): boolean {
  return history.steps.length > 1;
}

export function undo(history: PathHistory): PathHistory {
  const [first, ...rest] = history.steps;
  return canUndo(history) ? { ...history, steps: [first, ...rest.slice(0, -1)] } : history;
}

export function canReset(history: PathHistory): boolean {
  return !samePath(currentPath(history), history.saved);
}

export function reset(history: PathHistory): PathHistory {
  return canReset(history) ? pushStep(history, history.saved) : history;
}

export function setStopTime(
  history: PathHistory,
  index: number,
  stopTimeS: number | null,
): PathHistory {
  const nodeId = currentPath(history)[index]?.nodeId;
  const withStopTime = (path: Path): Path =>
    path.map((node, position) =>
      position === index && node.nodeId === nodeId ? { ...node, stopTimeS } : node,
    );
  const [first, ...rest] = history.steps;
  return { ...history, steps: [withStopTime(first), ...rest.map(withStopTime)] };
}
