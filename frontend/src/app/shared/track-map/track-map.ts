import { BreakpointObserver } from '@angular/cdk/layout';
import {
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  createEdges,
  createNodes,
  type EdgeSelectedChange,
  type EdgeWithDefaults,
  type Node,
  type NodeWithDefaults,
  type NodeSelectedChange,
  provideVflow,
  Vflow,
  type VflowComponent,
  withAccessibility,
} from 'ngx-vflow';
import { map } from 'rxjs';
import {
  type BlockDrawing,
  blocks,
  boxes,
  junctions,
  mapHeight,
  mapWidth,
  markPoint,
  markRowLeft,
  stations,
} from './track-map-drawing';

export interface Mark {
  nodeId: string;
  label: string;
  fromNodeId?: string;
  fraction?: number;
}

export type TrackMapMode = 'path-builder' | 'playback';

interface MarkGroup {
  nodeId: string;
  point: { x: number; y: number };
  above: boolean;
  labels: string[];
}

interface NodeData {
  kind: 'yard' | 'platform' | 'junction';
}

type MapFlow = VflowComponent<NodeWithDefaults<NodeData>, EdgeWithDefaults<BlockDrawing>>;

const narrowQuery = '(max-width: 599px)';
const narrowView = { x: -90, zoom: 0.38 };

const kindNames: Record<NodeData['kind'], string> = {
  yard: 'Yard',
  platform: 'Platform',
  junction: 'Junction point',
};

@Component({
  imports: [MatButton, Vflow],
  providers: [
    provideVflow(
      withAccessibility(() => {
        const trackMap = inject(TrackMap);
        return {
          flowLabel: 'Track map',
          nodeLabel: (node: Node) =>
            `${kindNames[(node.data?.() as NodeData | undefined)?.kind ?? 'platform']} ${node.id}`,
          nodeDescription: (node: Node) => trackMap.describe(node.id),
          edgeLabel: ({ edge }) => `Block ${edge.id}`,
          edgeDescription: (edge) => trackMap.describe(edge.id),
          nodeInstructions: ({ select }) => `If you can add it, press ${select}.`,
          edgeInstructions: ({ select }) => `If you can add it, press ${select}.`,
          selected: '',
          selectionUnavailable: '',
          movementUnavailable: '',
        };
      }),
    ),
  ],
  selector: 'app-track-map',
  styleUrl: './track-map.css',
  templateUrl: './track-map.html',
})
export class TrackMap {
  readonly path = input<readonly string[]>([]);
  readonly clickable = input<readonly string[]>([]);
  readonly marks = input<readonly Mark[]>([]);
  readonly held = input<readonly string[]>([]);
  readonly inConflict = input<readonly string[]>([]);
  readonly mode = input<TrackMapMode>('path-builder');
  readonly nodeClick = output<string>();

  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');
  protected readonly narrow = toSignal(
    inject(BreakpointObserver)
      .observe(narrowQuery)
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  protected readonly stations = stations;
  protected readonly blocks = blocks;
  private readonly focusable = computed(() => this.mode() === 'path-builder');
  protected readonly nodes = computed(() =>
    createNodes<NodeData>([
      ...boxes.map((box) => ({
        id: box.nodeId,
        point: { x: box.x, y: box.y },
        width: box.width,
        height: box.height,
        draggable: false,
        focusable: this.focusable(),
        data: { kind: box.kind },
      })),
      ...junctions.map((junction) => ({
        id: junction.id,
        point: { x: junction.x - 9, y: junction.y - 9 },
        width: 18,
        height: 18,
        draggable: false,
        selectable: false,
        focusable: false,
        data: { kind: 'junction' as const },
      })),
    ]),
  );
  protected readonly edges = computed(() =>
    createEdges(
      blocks.map((block) => ({
        id: block.blockId,
        source: block.from,
        target: block.to,
        interactionWidth: 0,
        focusable: this.focusable(),
        data: block,
      })),
    ),
  );
  private readonly entities = computed(
    () =>
      new Map<string, { selected: { set(value: boolean): void } }>([
        ...this.nodes().map((node) => [node.id, node] as const),
        ...this.edges().map((edge) => [edge.id, edge] as const),
      ]),
  );

  protected readonly inPath = computed(() => new Set(this.path()));
  protected readonly clickableIds = computed(() => new Set(this.clickable()));
  protected readonly lastNodeId = computed(() => this.path().at(-1) ?? null);
  protected readonly heldIds = computed(() => new Set(this.held()));
  protected readonly conflictIds = computed(() => new Set(this.inConflict()));
  protected readonly markGroups = computed(() => {
    const groups = new Map<string, MarkGroup>();
    for (const mark of this.marks()) {
      const group = groups.get(mark.nodeId);
      if (group) {
        group.labels.push(mark.label);
        continue;
      }
      const [x, y] = markPoint(mark.nodeId, mark.fromNodeId, mark.fraction);
      groups.set(mark.nodeId, {
        nodeId: mark.nodeId,
        point: { x, y },
        above: y < mapHeight / 2,
        labels: [mark.label],
      });
    }
    return [...groups.values()].map((group) => ({
      ...group,
      left: markRowLeft(group.point.x, group.labels.length),
    }));
  });

  protected readonly isJunction = (data: NodeData) => data.kind === 'junction';

  describe(id: string): string {
    const parts = [];
    if (this.lastNodeId() === id) {
      parts.push('Last node of the path.');
    } else if (this.inPath().has(id)) {
      parts.push('In the path.');
    }
    parts.push(this.clickableIds().has(id) ? 'You can add it now.' : 'You cannot add it now.');
    return parts.join(' ');
  }

  protected place(flow: MapFlow): void {
    if (this.narrow()) {
      const height = this.canvas().nativeElement.clientHeight;
      void flow.setViewport({ ...narrowView, y: (height - mapHeight * narrowView.zoom) / 2 });
    } else {
      this.fit(flow);
    }
  }

  protected fit(flow: MapFlow): void {
    const { clientWidth: width, clientHeight: height } = this.canvas().nativeElement;
    const zoom = Math.min(width / mapWidth, height / mapHeight);
    if (zoom > 0) {
      void flow.setViewport({
        x: (width - mapWidth * zoom) / 2,
        y: (height - mapHeight * zoom) / 2,
        zoom,
      });
    }
  }

  protected select(changes: readonly (NodeSelectedChange | EdgeSelectedChange)[]): void {
    for (const change of changes) {
      if (change.type !== 'select' || !change.selected) {
        continue;
      }
      this.entities().get(change.id)?.selected.set(false);
      if (this.clickableIds().has(change.id)) {
        this.nodeClick.emit(change.id);
      }
    }
  }
}
