import {
  addPathNode,
  canRemoveLastNode,
  canReset,
  canUndo,
  currentPath,
  type Path,
  type PathHistory,
  removeLastNode,
  reset,
  setStopTime,
  startPathHistory,
  undo,
} from './path-history';

const node = (nodeId: string, stopTimeS: number | null = null) => ({ nodeId, stopTimeS });
const nodeIdsOf = (history: PathHistory) => currentPath(history).map((pathNode) => pathNode.nodeId);
const saved: Path = [node('Y'), node('B1'), node('P1A', 60)];

describe('path history', () => {
  it('should start with an empty path for a new service and allow nothing', () => {
    const history = startPathHistory([]);
    expect(currentPath(history)).toEqual([]);
    expect(canRemoveLastNode(history)).toBe(false);
    expect(canUndo(history)).toBe(false);
    expect(canReset(history)).toBe(false);
    expect(removeLastNode(history)).toBe(history);
    expect(undo(history)).toBe(history);
    expect(reset(history)).toBe(history);
  });

  it('should start with the saved path of a service', () => {
    const history = startPathHistory(saved);
    expect(currentPath(history)).toBe(saved);
    expect(canRemoveLastNode(history)).toBe(true);
    expect(canUndo(history)).toBe(false);
    expect(canReset(history)).toBe(false);
  });

  it('should add a node at the end of the path', () => {
    const history = addPathNode(startPathHistory(saved), node('B3'));
    expect(nodeIdsOf(history)).toEqual(['Y', 'B1', 'P1A', 'B3']);
    expect(canUndo(history)).toBe(true);
    expect(canReset(history)).toBe(true);
  });

  it('should remove the last node as one step', () => {
    const history = removeLastNode(startPathHistory(saved));
    expect(nodeIdsOf(history)).toEqual(['Y', 'B1']);
    expect(canUndo(history)).toBe(true);
  });

  it('should undo one step at a time, including a remove', () => {
    let history = startPathHistory(saved);
    history = addPathNode(history, node('B3'));
    history = removeLastNode(history);
    history = removeLastNode(history);
    expect(nodeIdsOf(history)).toEqual(['Y', 'B1']);
    history = undo(history);
    expect(currentPath(history)).toEqual(saved);
    history = undo(history);
    expect(nodeIdsOf(history)).toEqual(['Y', 'B1', 'P1A', 'B3']);
    history = undo(history);
    expect(currentPath(history)).toBe(saved);
    expect(canUndo(history)).toBe(false);
  });

  it('should reset to the saved path as one step that undo can revert', () => {
    let history = startPathHistory(saved);
    history = addPathNode(addPathNode(history, node('B3')), node('B5'));
    history = reset(history);
    expect(currentPath(history)).toBe(saved);
    expect(canReset(history)).toBe(false);
    history = undo(history);
    expect(nodeIdsOf(history)).toEqual(['Y', 'B1', 'P1A', 'B3', 'B5']);
  });

  it('should reset a new service to an empty path', () => {
    const history = reset(addPathNode(addPathNode(startPathHistory([]), node('Y')), node('B2')));
    expect(currentPath(history)).toEqual([]);
  });

  it('should hold a two-way block twice in one path and undo each one alone', () => {
    let history = startPathHistory([]);
    for (const nodeId of ['Y', 'B1', 'P1A', 'B1']) {
      history = addPathNode(history, node(nodeId, nodeId === 'P1A' ? 60 : null));
    }
    expect(nodeIdsOf(history)).toEqual(['Y', 'B1', 'P1A', 'B1']);
    history = undo(history);
    expect(nodeIdsOf(history)).toEqual(['Y', 'B1', 'P1A']);
    history = removeLastNode(removeLastNode(history));
    expect(nodeIdsOf(history)).toEqual(['Y']);
  });

  it('should keep a typed stop time when undo brings its node back', () => {
    let history = startPathHistory(saved);
    history = setStopTime(history, 2, 90);
    expect(canUndo(history)).toBe(false);
    expect(canReset(history)).toBe(true);
    history = undo(removeLastNode(history));
    expect(currentPath(history)[2]).toEqual(node('P1A', 90));
    history = reset(history);
    expect(currentPath(history)[2]).toEqual(node('P1A', 60));
  });

  it('should keep a typed stop time in every step so that only reset restores the saved one', () => {
    let history = addPathNode(startPathHistory(saved), node('B3'));
    history = setStopTime(history, 2, 90);
    expect(history.steps.map((step) => step[2])).toEqual([node('P1A', 90), node('P1A', 90)]);
    history = undo(history);
    expect(currentPath(history)[2]).toEqual(node('P1A', 90));
    expect(canUndo(history)).toBe(false);
    expect(canReset(history)).toBe(true);
    history = reset(history);
    expect(currentPath(history)).toEqual(saved);
    expect(canReset(history)).toBe(false);
  });

  it('should not give a stop time to another node at the same position', () => {
    let history = startPathHistory([]);
    history = addPathNode(
      addPathNode(addPathNode(history, node('Y')), node('B1')),
      node('P1A', 60),
    );
    history = addPathNode(removeLastNode(history), node('Y'));
    history = setStopTime(history, 2, 90);
    history = undo(undo(history));
    expect(currentPath(history)[2]).toEqual(node('P1A', 60));
  });
});
