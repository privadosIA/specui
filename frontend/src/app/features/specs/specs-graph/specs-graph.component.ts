import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { LucideHouse, LucideMaximize, LucideZoomIn, LucideZoomOut } from '@lucide/angular';
import { Edge, HtmlTemplateNode, Vflow, VflowComponent } from 'ngx-vflow';
import { ThemeService } from '../../../services/theme.service';
import { ContextMenuDirective, ContextMenuRequest } from '../../../shared/directives/context-menu.directive';
import { SpecsOverview } from '../../../shared/models';
import { GEdge, GNode, GraphFilters, NODE_H, NODE_W, buildSpecsGraph, effectText, neighborhood } from '../../../shared/utils/specs-graph';

interface NodeData { n: GNode; dim: boolean; selected: boolean; tip: string }
interface EdgeData { e: GEdge; dim: boolean; hot: boolean; tip: string }

const dataKey = (d: NodeData): string => `${d.dim}|${d.selected}`;

/**
 * El grafo de specs y cambios: los cambios a la izquierda, las specs a la derecha y una flecha de cada cambio a cada spec
 * que toca, coloreada por lo que le hizo (añadió / modificó / quitó / renombró). Solo lectura. Se carga en diferido
 * (`@defer`) para que `ngx-vflow` solo se descargue al abrir la vista. Al pasar el ratón por un nodo se resalta su
 * vecindario; un clic lo abre en el detalle.
 */
@Component({
  selector: 'app-specs-graph',
  imports: [ContextMenuDirective, LucideHouse, LucideMaximize, LucideZoomIn, LucideZoomOut, Vflow],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './specs-graph.component.html',
  styleUrl: './specs-graph.component.scss',
})
export class SpecsGraphComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly theme = inject(ThemeService);
  private readonly flow = viewChild(VflowComponent);

  readonly overview = input.required<SpecsOverview>();
  readonly filters = input.required<GraphFilters>();
  /** `s:<capacidad>` o `c:<id>` del nodo abierto en el detalle */
  readonly selectedKey = input<string | null>(null);

  readonly nodeClicked = output<GNode>();
  /** Botón derecho sobre un nodo (sin cambiar la selección). */
  readonly nodeMenu = output<{ node: GNode; request: ContextMenuRequest }>();

  readonly hovered = signal<string | null>(null);
  readonly graph = computed(() => buildSpecsGraph(this.overview(), this.filters()));
  private readonly near = computed(() => { const h = this.hovered(); return h ? neighborhood(h, this.graph()) : null; });

  /** Colores del tema actual (se recalculan al cambiar de tema). */
  private readonly palette = computed(() => {
    this.theme.resolved();
    const css = getComputedStyle(this.host.nativeElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    return {
      added: v('--op-added'), modified: v('--op-modified'), removed: v('--op-removed'), renamed: v('--op-renamed'),
      dots: v('--border-strong'), canvas: v('--bg'),
    };
  });

  readonly background = computed(() => ({ type: 'dots' as const, gap: 24, size: 1.4, color: this.palette().dots, backgroundColor: this.palette().canvas }));
  readonly connection = { validator: () => false };
  readonly effects: { key: string; label: string }[] = [
    { key: 'added', label: 'añade' }, { key: 'modified', label: 'modifica' }, { key: 'renamed', label: 'renombra' }, { key: 'removed', label: 'quita' },
  ];

  readonly model = computed(() => {
    const g = this.graph();
    const colors = this.palette();
    const nodes: HtmlTemplateNode<NodeData>[] = g.nodes.map(n => ({
      id: n.key, type: 'html-template', point: signal({ x: n.x, y: n.y }), width: signal(NODE_W), height: signal(NODE_H), draggable: signal(false),
      data: signal<NodeData>(this.nodeData(n)),
    }));
    const edges: Edge<EdgeData>[] = g.edges.map(e => ({
      id: e.key, source: e.source, target: e.target, type: 'template', curve: signal('bezier' as const),
      markers: signal({ end: { type: 'arrow-closed' as const, width: 10, height: 10, color: colors[e.effect] } }),
      data: signal<EdgeData>(this.edgeData(e)),
    }));
    return { nodes, edges };
  });

  private nodeData(n: GNode): NodeData {
    const near = this.near();
    return { n, dim: near !== null && !near.nodes.has(n.key), selected: this.selectedKey() === n.key, tip: `${n.label}\n${n.sub}` };
  }

  private edgeData(e: GEdge): EdgeData {
    const near = this.near();
    return { e, dim: near !== null && !near.edges.has(e.key), hot: near !== null && near.edges.has(e.key), tip: `${e.source.slice(2)} → ${e.target.slice(2)}: ${effectText(e)}` };
  }

  private readonly lastKeys = new WeakMap<object, string>();

  constructor() {
    // Si el lienzo cambia de ancho (se abre o se cierra el detalle), se vuelve a encuadrar para que las dos columnas sigan a la vista
    const el = this.host.nativeElement;
    let lastWidth = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      const w = el.clientWidth;
      if (lastWidth && Math.abs(w - lastWidth) > 40) { clearTimeout(timer); timer = setTimeout(() => this.top(), 200); }
      lastWidth = w;
    }) : null;
    ro?.observe(el);
    inject(DestroyRef).onDestroy(() => { ro?.disconnect(); clearTimeout(timer); });

    // Resaltado y selección: solo se reescribe la señal de lo que cambió
    effect(() => {
      const { nodes, edges } = this.model();
      this.hovered(); this.selectedKey();
      untracked(() => {
        for (const n of nodes) {
          const d = this.nodeData(n.data!().n); const k = dataKey(d);
          if (this.lastKeys.get(n) !== k) { this.lastKeys.set(n, k); n.data!.set(d); }
        }
        for (const e of edges) {
          const d = this.edgeData(e.data!().e); const k = `${d.dim}|${d.hot}`;
          if (this.lastKeys.get(e) !== k) { this.lastKeys.set(e, k); e.data!.set(d); }
        }
      });
    });

    // Encuadre: al mostrarse y cuando cambia QUÉ se ve (filtros), nunca al pasar el ratón ni al seleccionar
    let lastFit = '';
    effect(() => {
      const key = this.graph().nodes.map(n => n.key).join('|');
      const flow = this.flow();
      if (!flow || key === lastFit) return;
      lastFit = key;
      // Un grafo alto, entero en pantalla, se vería ilegible: se encuadra la parte de arriba (lo más reciente) a un tamaño que se lee.
      untracked(() => setTimeout(() => flow.fitView({ padding: 0.1, duration: 0, nodes: this.topKeys() }), 80));
    });
  }

  /** Los nodos de la parte alta (≈ 12 filas): lo que se ve al abrir el grafo. Vacío = todo, si ya cabe. */
  private topKeys(): string[] {
    const nodes = this.graph().nodes;
    const limit = 12 * (NODE_H + 14);
    return nodes.some(n => n.y > limit) ? nodes.filter(n => n.y <= limit).map(n => n.key) : [];
  }

  hover(key: string | null): void { this.hovered.set(key); }
  click(n: GNode): void { this.nodeClicked.emit(n); }
  zoom(factor: number): void { const f = this.flow(); if (f) f.zoomTo(f.viewport().zoom * factor); }
  fit(): void { this.flow()?.fitView({ padding: 0.08, duration: 200 }); }
  top(): void { this.flow()?.fitView({ padding: 0.1, duration: 200, nodes: this.topKeys() }); }
}
