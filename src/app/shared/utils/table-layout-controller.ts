import { computed, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  TableColumnDef,
  TableLayoutService,
  TableLayoutState,
  clampColumnWidth
} from '../../core/services/table-layout.service';

export class TableLayoutController {
  private readonly defByKey: Map<string, TableColumnDef>;
  readonly order = signal<string[]>([]);
  readonly widths = signal<Record<string, number>>({});
  readonly hidden = signal<string[]>([]);
  readonly draggingKey = signal<string | null>(null);
  readonly dropTargetKey = signal<string | null>(null);
  readonly isCustomized = signal<boolean>(false);

  readonly toggleableColumns: readonly TableColumnDef[];

  readonly gridCols = computed(() => {
    const w = this.widths();
    const hiddenSet = new Set(this.hidden());
    const visibleKeys = this.order().filter(key => !hiddenSet.has(key));

    // Give the last visible flexible column `1fr` so the grid always fills the card width (no trailing blank strip).
    let flexIdx = -1;
    for (let i = visibleKeys.length - 1; i >= 0; i--) {
      const def = this.defByKey.get(visibleKeys[i]);
      if (def && !def.fixed && def.key !== 'actions') {
        flexIdx = i;
        break;
      }
    }

    return visibleKeys
      .map((key, idx) => {
        const def = this.defByKey.get(key);
        const px = w[key] ?? def?.defaultWidth ?? 120;
        return idx === flexIdx ? `minmax(${px}px, 1fr)` : `${px}px`;
      })
      .join(' ');
  });

  readonly minTableWidth = computed(() => {
    const w = this.widths();
    const hiddenSet = new Set(this.hidden());
    const total = this.order()
      .filter(key => !hiddenSet.has(key))
      .reduce((sum, key) => {
        const def = this.defByKey.get(key);
        return sum + (w[key] ?? def?.defaultWidth ?? 120);
      }, 0);
    return `${total}px`;
  });

  private activeCleanup: (() => void) | null = null;
  private hydrateSub: Subscription | null = null;

  constructor(
    private readonly tableId: string,
    private readonly defs: readonly TableColumnDef[],
    private readonly service: TableLayoutService
  ) {
    this.defByKey = new Map(defs.map(d => [d.key, d]));
    this.toggleableColumns = defs.filter(d => !d.fixed && d.hideable !== false && Boolean(d.label));

    const loaded = this.service.load(tableId, defs);
    this.applyState(loaded);

    this.hydrateSub = this.service.loadFromServer(tableId, defs).subscribe(remote => {
      if (remote) {
        this.applyState(remote);
      }
    });
  }

  private applyState(state: TableLayoutState): void {
    this.order.set(state.order);
    this.widths.set(state.widths);
    this.hidden.set(state.hidden);
    this.isCustomized.set(this.computeIsCustomized(state.order, state.widths, state.hidden));
  }

  private computeIsCustomized(order: string[], widths: Record<string, number>, hidden: string[]): boolean {
    if (hidden.length > 0) return true;
    if (order.length !== this.defs.length) return true;
    for (let i = 0; i < this.defs.length; i++) {
      const def = this.defs[i];
      if (order[i] !== def.key) return true;
      if ((widths[def.key] ?? def.defaultWidth) !== def.defaultWidth) return true;
    }
    return false;
  }

  orderOf(key: string): number {
    const idx = this.order().indexOf(key);
    return idx >= 0 ? idx : this.defs.length;
  }

  isFixed(key: string): boolean {
    return Boolean(this.defByKey.get(key)?.fixed);
  }

  isHidden(key: string): boolean {
    return this.hidden().includes(key);
  }

  isDragging(key: string): boolean {
    return this.draggingKey() === key;
  }

  isDropTarget(key: string): boolean {
    return this.dropTargetKey() === key;
  }

  private persist(): void {
    const state: TableLayoutState = {
      version: 1,
      order: this.order(),
      widths: this.widths(),
      hidden: this.hidden()
    };
    this.service.save(this.tableId, state);
    this.isCustomized.set(this.computeIsCustomized(state.order, state.widths, state.hidden));
  }

  toggleColumn(key: string): void {
    const def = this.defByKey.get(key);
    if (!def || def.fixed || def.hideable === false) return;

    const current = this.hidden();
    if (current.includes(key)) {
      this.hidden.set(current.filter(k => k !== key));
    } else {
      // Keep at least one toggleable column visible
      const visibleToggleable = this.toggleableColumns.filter(d => !current.includes(d.key));
      if (visibleToggleable.length <= 1) return;
      this.hidden.set([...current, key]);
    }
    this.persist();
  }

  moveColumn(sourceKey: string, targetKey: string): void {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return;
    if (this.isFixed(sourceKey) || this.isFixed(targetKey)) return;

    const current = [...this.order()];
    const fromIdx = current.indexOf(sourceKey);
    const toIdx = current.indexOf(targetKey);
    if (fromIdx < 0 || toIdx < 0) return;

    current.splice(fromIdx, 1);
    current.splice(toIdx, 0, sourceKey);
    this.order.set(current);
    this.persist();
  }

  onDragStart(key: string, event: DragEvent): void {
    if (this.isFixed(key)) {
      event.preventDefault();
      return;
    }
    this.draggingKey.set(key);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', key);
    }
  }

  onDragOver(key: string, event: DragEvent): void {
    const source = this.draggingKey();
    if (!source || source === key || this.isFixed(key)) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.dropTargetKey() !== key) {
      this.dropTargetKey.set(key);
    }
  }

  onDragLeave(key: string): void {
    if (this.dropTargetKey() === key) {
      this.dropTargetKey.set(null);
    }
  }

  onDrop(targetKey: string, event: DragEvent): void {
    event.preventDefault();
    const sourceKey = this.draggingKey() || event.dataTransfer?.getData('text/plain') || '';
    this.draggingKey.set(null);
    this.dropTargetKey.set(null);
    if (sourceKey) {
      this.moveColumn(sourceKey, targetKey);
    }
  }

  onDragEnd(): void {
    this.draggingKey.set(null);
    this.dropTargetKey.set(null);
  }

  onResizeStart(key: string, event: PointerEvent): void {
    const def = this.defByKey.get(key);
    if (!def || def.fixed) return;
    event.preventDefault();
    event.stopPropagation();

    this.activeCleanup?.();

    const startX = event.clientX;
    const startWidth = this.widths()[key] ?? def.defaultWidth;

    const onMove = (moveEvent: PointerEvent): void => {
      const nextWidth = clampColumnWidth(startWidth + (moveEvent.clientX - startX), def);
      this.widths.update(prev => (prev[key] === nextWidth ? prev : { ...prev, [key]: nextWidth }));
    };

    const onUp = (): void => {
      cleanup();
      this.persist();
    };

    const cleanup = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      this.activeCleanup = null;
    };

    this.activeCleanup = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  resetColumnWidth(key: string, event?: Event): void {
    event?.stopPropagation();
    const def = this.defByKey.get(key);
    if (!def || def.fixed) return;
    this.widths.update(prev => ({ ...prev, [key]: def.defaultWidth }));
    this.persist();
  }

  resetAll(): void {
    this.activeCleanup?.();
    const defaultOrder = this.defs.map(d => d.key);
    const defaultWidths: Record<string, number> = {};
    for (const d of this.defs) {
      defaultWidths[d.key] = d.defaultWidth;
    }
    this.order.set(defaultOrder);
    this.widths.set(defaultWidths);
    this.hidden.set([]);
    this.isCustomized.set(false);
    this.service.reset(this.tableId);
  }

  destroy(): void {
    this.activeCleanup?.();
    this.hydrateSub?.unsubscribe();
  }
}
