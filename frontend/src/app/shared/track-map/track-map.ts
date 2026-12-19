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
import { isBlock, isYard } from '../../domain/track-graph';
import {
  areas,
  type BlockDrawing,
  blocks,
  boxes,
  fitView,
  junctions,
  mapHeight,
  mapWidth,
  markPoint,
  markRow,
  narrowZoomFloor,
  type Point,
  type Rect,
  yardMarkGap,
  zoomFloor,
} from './track-map-drawing';

export interface Mark {
  nodeId: string;
  label: string;
  fromNodeId?: string;
  fraction?: number;
}

export type LegendSwatch =
  | 'path'
  | 'last'
  | 'clickable'
  | 'lit'
  | 'changed'
  | 'faulty'
  | 'vehicle'
  | 'held'
  | 'in-conflict'
  | 'in-warning'
  | `group group-${number}`;

export interface LegendItem {
  readonly swatch?: LegendSwatch;
  readonly text: string;
}

export const pathLegend: readonly LegendItem[] = [
  { swatch: 'path', text: 'Path' },
  { swatch: 'last', text: 'Last node' },
  { swatch: 'clickable', text: 'Click to add' },
  { text: '○ Junction point' },
];

interface MarkGroup {
  nodeId: string;
  labels: string[];
  dots: Point[];
}

interface NodeData {
  kind: 'yard' | 'platform' | 'junction';
}

type MapFlow = VflowComponent<NodeWithDefaults<NodeData>, EdgeWithDefaults<BlockDrawing>>;

const narrowQuery = '(max-width: 599px)';
const narrowView = { x: -200, zoom: 0.38 };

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
          nodeInstructions: ({ select }) => trackMap.instructions(select),
          edgeInstructions: ({ select }) => trackMap.instructions(select),
          selected: '',
          selectionAnnouncement: () => '',
          selectionClearedAnnouncement: '',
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
  readonly selectable = input<readonly string[]>([]);
  readonly marks = input<readonly Mark[]>([]);
  readonly held = input<readonly string[]>([]);
  readonly inConflict = input<readonly string[]>([]);
  readonly inWarning = input<readonly string[]>([]);
  readonly lit = input<string | null>(null);
  readonly changed = input<readonly string[]>([]);
  readonly faulty = input<readonly string[]>([]);
  readonly interlockOverlay = input(false);
  readonly interactive = input(true);
  readonly legend = input<readonly LegendItem[]>(pathLegend);
  readonly narrowHint = input('');
  readonly describeNode = input<((id: string) => string) | null>(null);
  readonly nodeInstructions = input<((select: string) => string) | null>(null);
  readonly nodeClick = output<string>();

  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');
  private readonly flow = viewChild<MapFlow>('flow');
  protected readonly narrow = toSignal(
    inject(BreakpointObserver)
      .observe(narrowQuery)
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );
  protected readonly minZoom = computed(() => (this.narrow() ? narrowZoomFloor : zoomFloor));

  protected readonly areas = areas;
  protected readonly blocks = blocks;
  protected readonly mapWidth = mapWidth;
  protected readonly mapHeight = mapHeight;
  protected readonly yardMarkGap = yardMarkGap;
  protected readonly nodes = computed(() =>
    createNodes<NodeData>([
      ...boxes.map((box) => ({
        id: box.nodeId,
        point: { x: box.x, y: box.y },
        width: box.width,
        height: box.height,
        draggable: false,
        focusable: this.isFocusable(box.nodeId),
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
        focusable: this.isFocusable(block.blockId),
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
  protected readonly selectableIds = computed(() => new Set(this.selectable()));
  protected readonly lastNodeId = computed(() => this.path().at(-1) ?? null);
  protected readonly heldIds = computed(() => new Set(this.held()));
  protected readonly conflictIds = computed(() => new Set(this.inConflict()));
  protected readonly warningIds = computed(() => new Set(this.inWarning()));
  protected readonly changedIds = computed(() => new Set(this.changed()));
  protected readonly faultyIds = computed(() => new Set(this.faulty()));
  protected readonly markGroups = computed(() => {
    const groups = new Map<string, MarkGroup>();
    for (const mark of this.marks()) {
      const group = groups.get(mark.nodeId) ?? { nodeId: mark.nodeId, labels: [], dots: [] };
      group.labels.push(mark.label);
      if (isBlock(mark.nodeId)) {
        group.dots.push(markPoint(mark.nodeId, mark.fromNodeId, mark.fraction));
      }
      groups.set(mark.nodeId, group);
    }
    return [...groups.values()].map((group): MarkGroup & { row: Rect } => ({
      ...group,
      row: markRow(group.nodeId, group.labels.length),
    }));
  });
  protected readonly dots = computed(() =>
    this.markGroups().flatMap((group) => group.dots.map(([x, y]) => ({ x, y }))),
  );

  protected readonly isYard = isYard;
  protected readonly isJunction = (data: NodeData) => data.kind === 'junction';

  describe(id: string): string {
    const describeNode = this.describeNode();
    if (describeNode) {
      return describeNode(id);
    }
    const parts = [];
    if (this.lastNodeId() === id) {
      parts.push('Last node of the path.');
    } else if (this.inPath().has(id)) {
      parts.push('In the path.');
    }
    parts.push(this.clickableIds().has(id) ? 'You can add it now.' : 'You cannot add it now.');
    return parts.join(' ');
  }

  instructions(select: string): string {
    return this.nodeInstructions()?.(select) ?? `If you can add it, press ${select}.`;
  }

  reveal(blockId: string): void {
    const flow = this.flow();
    const tag = blocks.find((block) => block.blockId === blockId)?.tag;
    if (!this.narrow() || !flow || !tag) {
      return;
    }
    const { clientWidth: width, clientHeight: height } = this.canvas().nativeElement;
    const { zoom } = narrowView;
    void flow.setViewport({
      x: width / 2 - (tag.x + tag.width / 2) * zoom,
      y: (height - mapHeight * zoom) / 2,
      zoom,
    });
  }

  private isFocusable(id: string): boolean {
    return this.interactive() && (this.selectable().length === 0 || this.selectableIds().has(id));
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
    const view = fitView(width, height);
    if (view.zoom > 0) {
      void flow.setViewport(view);
    }
  }

  protected select(changes: readonly (NodeSelectedChange | EdgeSelectedChange)[]): void {
    for (const change of changes) {
      if (change.type !== 'select' || !change.selected) {
        continue;
      }
      this.entities().get(change.id)?.selected.set(false);
      if (this.clickableIds().has(change.id) || this.selectableIds().has(change.id)) {
        this.nodeClick.emit(change.id);
      }
    }
  }
}
