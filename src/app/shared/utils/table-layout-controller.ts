import { computed, signal } from '@angular/core';
import {
  TableColumnDef,
  TableLayoutService,
  clampColumnWidth
} from '../../core/services/table-layout.service';

export class TableLayoutController {
  private readonly defByKey: Map<string, TableColumnDef>;
  readonly order = signal<string[]>([]);
  readonly widths = signal<Record<string, number>>({});
  readonly draggingKey = signal<string | null>(null);
  readonly dropTargetKey = signal<string | null>(null);
  readonly isCustomized = signal<boolean>(false);

  readonly gridCols = computed(() => {
    const w = this.widths();
    return this.order()
      .map(key => {
        const def = this.defByKey.get(key);
        const px = w[key] ?? def?.defaultWidth ?? 120;
        return `${px}px`;
      })
      .join(' ');
  });

  readonly minTableWidth = computed(() => {
    const w = this.widths();
    const total = this.order().reduce((sum, key) => {
      const def = this.defByKey.get(key);
      return sum + (w[key] ?? def?.defaultWidth ?? 120);
    }, 0);
    return `${total}px`;
  });

  private activeCleanup: (() => void) | null = null;

  constructor(
    private readonly tableId: string,
    private readonly defs: readonly TableColumnDef[],
    private readonly service: TableLayoutService
  ) {
    this.defByKey = new Map(defs.map(d => [d.key, d]));
    const loaded = this.service.load(tableId, defs);
    this.order.set(loaded.order);
    this.widths.set(loaded.widths);
    this.isCustomized.set(this.computeIsCustomized(loaded.order, loaded.widths));
  }

  private computeIsCustomized(order: string[], widths: Record<string, number>): boolean {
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

  isDragging(key: string): boolean {
    return this.draggingKey() === key;
  }

  isDropTarget(key: string): boolean {
    return this.dropTargetKey() === key;
  }

  private persist(): void {
    const order = this.order();
    const widths = this.widths();
    this.service.save(this.tableId, { order, widths });
    this.isCustomized.set(this.computeIsCustomized(order, widths));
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
    this.isCustomized.set(false);
    this.service.reset(this.tableId);
  }

  destroy(): void {
    this.activeCleanup?.();
  }
}
