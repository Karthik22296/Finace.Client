import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';

export interface TableColumnDef {
  readonly key: string;
  readonly defaultWidth: number;
  readonly minWidth?: number;
  readonly fixed?: boolean;
}

export interface TableLayoutState {
  order: string[];
  widths: Record<string, number>;
}

const STORAGE_PREFIX = 'finance_table_layout_v1';
const DEFAULT_MIN_WIDTH = 64;
const MAX_WIDTH = 720;

export function clampColumnWidth(value: unknown, def: TableColumnDef): number {
  const min = def.minWidth ?? DEFAULT_MIN_WIDTH;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return def.defaultWidth;
  }
  return Math.max(min, Math.min(MAX_WIDTH, Math.round(value)));
}

export function normalizeTableLayout(
  raw: unknown,
  defs: readonly TableColumnDef[]
): TableLayoutState {
  const defByKey = new Map(defs.map(d => [d.key, d]));
  const defaultOrder = defs.map(d => d.key);
  const widths: Record<string, number> = {};
  for (const d of defs) {
    widths[d.key] = d.defaultWidth;
  }

  if (!raw || typeof raw !== 'object') {
    return { order: defaultOrder, widths };
  }

  const candidate = raw as { order?: unknown; widths?: unknown };
  const order: string[] = [];
  const seen = new Set<string>();

  if (Array.isArray(candidate.order)) {
    for (const key of candidate.order) {
      if (typeof key === 'string' && defByKey.has(key) && !seen.has(key)) {
        order.push(key);
        seen.add(key);
      }
    }
  }

  for (const d of defs) {
    if (!seen.has(d.key)) {
      order.push(d.key);
    }
  }

  if (candidate.widths && typeof candidate.widths === 'object') {
    const rawWidths = candidate.widths as Record<string, unknown>;
    for (const d of defs) {
      if (d.key in rawWidths) {
        widths[d.key] = clampColumnWidth(rawWidths[d.key], d);
      }
    }
  }

  return { order, widths };
}

@Injectable({ providedIn: 'root' })
export class TableLayoutService {
  private readonly authService = inject(AuthService);

  private storageKey(tableId: string): string {
    const user = this.authService.currentUser() as { id?: string | number; userId?: string | number; userName?: string } | null;
    const rawUser = user?.id ?? user?.userId ?? user?.userName ?? 'anonymous';
    return `${STORAGE_PREFIX}:${String(rawUser)}:${tableId}`;
  }

  load(tableId: string, defs: readonly TableColumnDef[]): TableLayoutState {
    try {
      const raw = localStorage.getItem(this.storageKey(tableId));
      if (!raw) {
        return normalizeTableLayout(null, defs);
      }
      return normalizeTableLayout(JSON.parse(raw), defs);
    } catch {
      return normalizeTableLayout(null, defs);
    }
  }

  save(tableId: string, state: TableLayoutState): void {
    try {
      localStorage.setItem(this.storageKey(tableId), JSON.stringify(state));
    } catch {
      // Ignore storage quota or security errors
    }
  }

  reset(tableId: string): void {
    try {
      localStorage.removeItem(this.storageKey(tableId));
    } catch {
      // Ignore storage security errors
    }
  }
}
