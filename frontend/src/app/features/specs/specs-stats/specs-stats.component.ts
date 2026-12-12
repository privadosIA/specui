import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, computed, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import type { Chart, ChartConfiguration, Plugin } from 'chart.js';
import { ThemeService } from '../../../services/theme.service';
import { SpecsOverview } from '../../../shared/models';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { prefersReducedMotion, staggerFadeUp } from '../../../shared/utils/motion';
import { StatsScope, computeStats, percent } from '../../../shared/utils/specs-stats';

/** Colores del tema actual, leídos de los tokens (los gráficos se dibujan en un canvas y no ven el CSS). */
interface Palette {
  text: string; text2: string; text3: string; grid: string; surface: string; border: string;
  series1: string; series2: string; added: string; modified: string; renamed: string; removed: string;
}

/** Rotula el valor en la punta de cada barra horizontal (etiquetas con la tinta de texto, nunca con el color del dato). */
const valueLabels: Plugin<'bar'> = {
  id: 'valueLabels',
  afterDatasetsDraw(chart, _args, opts: Record<string, unknown>) {
    const { ctx } = chart;
    ctx.save();
    ctx.fillStyle = String(opts['color']);
    ctx.font = String(opts['font']);
    ctx.textBaseline = 'middle';
    chart.data.datasets.forEach((ds, i) => {
      chart.getDatasetMeta(i).data.forEach((bar, idx) => {
        const v = ds.data[idx] as number;
        if (!v) return;
        ctx.fillText(String(v), bar.x + 8, bar.y);
      });
    });
    ctx.restore();
  },
};

/**
 * Estadísticas del proyecto: totales, actividad por mes, operaciones de los deltas, specs más cambiadas y estados. Se
 * calculan solo con el resumen (nada de endpoints nuevos). Los gráficos usan `chart.js`, que se descarga al abrir la vista.
 * Cada gráfico tiene su tabla equivalente (`Ver como tabla`): nada depende solo del color ni del ratón.
 */
@Component({
  selector: 'app-specs-stats',
  imports: [StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './specs-stats.component.html',
  styleUrl: './specs-stats.component.scss',
})
export class SpecsStatsComponent implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly theme = inject(ThemeService);

  readonly overview = input.required<SpecsOverview>();
  readonly scope = input<StatsScope>('all');

  readonly specOpened = output<string>();

  readonly stats = computed(() => computeStats(this.overview(), this.scope()));
  readonly isEmpty = computed(() => { const t = this.stats().totals; return t.specs === 0 && t.activeChanges + t.archivedChanges === 0; });
  readonly tasksPercent = computed(() => percent(this.stats().totals.tasksDone, this.stats().totals.tasksTotal));
  readonly operationRows = computed(() => {
    const o = this.stats().operations;
    return [
      { key: 'added', label: 'Añadidos', value: o.added },
      { key: 'modified', label: 'Modificados', value: o.modified },
      { key: 'renamed', label: 'Renombrados', value: o.renamed },
      { key: 'removed', label: 'Quitados', value: o.removed },
    ];
  });
  readonly statusMax = computed(() => Math.max(1, ...(this.stats().statuses ?? []).map(s => s.count)));
  readonly scopeLabel = computed(() => ({ all: 'todos los cambios', active: 'los cambios en curso', archived: 'los cambios archivados' })[this.scope()]);

  private readonly activityCanvas = viewChild<ElementRef<HTMLCanvasElement>>('activity');
  private readonly operationsCanvas = viewChild<ElementRef<HTMLCanvasElement>>('operations');
  private readonly topCanvas = viewChild<ElementRef<HTMLCanvasElement>>('top');

  private charts: Chart[] = [];
  private destroyed = false;
  /** Número del último render pedido: si mientras se descargaba `chart.js` se pidió otro, el viejo no dibuja (ni destruye lo nuevo). */
  private renderSeq = 0;

  constructor() {
    // Se redibuja al cambiar los datos, el ámbito o el tema; un gráfico nunca se queda con los colores del tema anterior
    effect(() => {
      const stats = this.stats();
      this.theme.resolved();
      const canvases = { activity: this.activityCanvas(), operations: this.operationsCanvas(), top: this.topCanvas() };
      untracked(() => void this.render(stats, canvases));
    });
    afterNextRender(() => staggerFadeUp(this.host.nativeElement.querySelectorAll('.tile')));
  }

  private palette(): Palette {
    const css = getComputedStyle(this.host.nativeElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    return {
      text: v('--text'), text2: v('--text-2'), text3: v('--text-3'), grid: v('--border'), surface: v('--surface'), border: v('--border-strong'),
      series1: v('--series-1'), series2: v('--series-2'),
      added: v('--op-added'), modified: v('--op-modified'), renamed: v('--op-renamed'), removed: v('--op-removed'),
    };
  }

  private async render(stats: ReturnType<typeof computeStats>, c: { activity?: ElementRef<HTMLCanvasElement>; operations?: ElementRef<HTMLCanvasElement>; top?: ElementRef<HTMLCanvasElement> }): Promise<void> {
    const seq = ++this.renderSeq;
    const { Chart } = await import('chart.js/auto');
    if (this.destroyed || seq !== this.renderSeq) return;
    this.charts.forEach(ch => ch.destroy());
    this.charts = [];

    const p = this.palette();
    const font = { family: getComputedStyle(this.host.nativeElement).getPropertyValue('--font-body').trim() || 'sans-serif', size: 12 };
    const monoFont = `600 12px ${getComputedStyle(this.host.nativeElement).getPropertyValue('--font-mono').trim() || 'monospace'}`;
    const animation = prefersReducedMotion() ? false as const : { duration: 600, easing: 'easeOutQuart' as const };

    const tooltip = {
      backgroundColor: p.surface, titleColor: p.text, bodyColor: p.text2, borderColor: p.border, borderWidth: 1,
      padding: 10, boxPadding: 4, cornerRadius: 10, titleFont: { ...font, weight: 'bold' as const }, bodyFont: font,
    };
    const axisBase = { grid: { color: p.grid, lineWidth: 1 }, border: { display: false }, ticks: { color: p.text3, font } };
    const noGrid = { ...axisBase, grid: { display: false } };

    // ── Actividad por mes: columnas apiladas, archivados + en curso ──
    if (c.activity && stats.months.length) {
      const config: ChartConfiguration<'bar'> = {
        type: 'bar',
        data: {
          labels: stats.months.map(m => m.label),
          datasets: [
            { label: 'Archivados', data: stats.months.map(m => m.archived), backgroundColor: p.series1, borderColor: p.surface, borderWidth: 2 },
            { label: 'En curso', data: stats.months.map(m => m.active), backgroundColor: p.series2, borderColor: p.surface, borderWidth: 2 },
          ].map(d => ({ ...d, maxBarThickness: 24, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom' as const })),
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation,
          interaction: { mode: 'index', intersect: false },
          scales: { x: { ...noGrid, stacked: true, ticks: { ...noGrid.ticks, maxRotation: 0, autoSkipPadding: 14 } }, y: { ...axisBase, stacked: true, beginAtZero: true, ticks: { ...axisBase.ticks, precision: 0 } } },
          plugins: { legend: { display: false }, tooltip },
        },
      };
      this.charts.push(new Chart(c.activity.nativeElement, config));
    }

    // ── Operaciones de los deltas: barras horizontales, una por operación ──
    if (c.operations) {
      const rows = this.operationRows();
      const colors = { added: p.added, modified: p.modified, renamed: p.renamed, removed: p.removed } as Record<string, string>;
      const config: ChartConfiguration<'bar'> = {
        type: 'bar',
        data: { labels: rows.map(r => r.label), datasets: [{ label: 'Requisitos', data: rows.map(r => r.value), backgroundColor: rows.map(r => colors[r.key]), maxBarThickness: 24, borderRadius: { topRight: 4, bottomRight: 4 }, borderSkipped: 'start' }] },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation,
          layout: { padding: { right: 44 } },
          scales: { x: { ...axisBase, beginAtZero: true, ticks: { ...axisBase.ticks, precision: 0 } }, y: { ...noGrid, ticks: { color: p.text2, font } } },
          plugins: { legend: { display: false }, tooltip, valueLabels: { color: p.text, font: monoFont } } as never,
        },
        plugins: [valueLabels],
      };
      this.charts.push(new Chart(c.operations.nativeElement, config));
    }

    // ── Specs más cambiadas: barras horizontales; un clic abre la spec ──
    if (c.top && stats.topSpecs.length) {
      const top = stats.topSpecs;
      const config: ChartConfiguration<'bar'> = {
        type: 'bar',
        data: { labels: top.map(t => t.capability), datasets: [{ label: 'Cambios', data: top.map(t => t.changes), backgroundColor: p.series1, maxBarThickness: 20, borderRadius: { topRight: 4, bottomRight: 4 }, borderSkipped: 'start' }] },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation,
          layout: { padding: { right: 44 } },
          onHover: (event, elements) => { (event.native?.target as HTMLElement | undefined)?.style.setProperty('cursor', elements.length ? 'pointer' : 'default'); },
          onClick: (_event, elements) => { const i = elements[0]?.index; if (i !== undefined) this.specOpened.emit(top[i].capability); },
          scales: { x: { ...axisBase, beginAtZero: true, ticks: { ...axisBase.ticks, precision: 0 } }, y: { ...noGrid, ticks: { color: p.text2, font: { ...font, family: getComputedStyle(this.host.nativeElement).getPropertyValue('--font-mono').trim() || 'monospace' } } } },
          plugins: { legend: { display: false }, tooltip, valueLabels: { color: p.text, font: monoFont } } as never,
        },
        plugins: [valueLabels],
      };
      this.charts.push(new Chart(c.top.nativeElement, config));
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.charts.forEach(ch => ch.destroy());
  }

  barWidth(count: number): number {
    return (count / this.statusMax()) * 100;
  }
}
