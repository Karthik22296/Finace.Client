import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuthService } from './auth.service';

export interface TableColumnDef {
  readonly key: string;
  readonly label?: string;
  readonly defaultWidth: number;
  readonly minWidth?: number;
  readonly fixed?: boolean;
  readonly hideable?: boolean;
}

export interface TableLayoutState {
  version: number;
  order: string[];
  widths: Record<string, number>;
  hidden: string[];
}

interface UserPreferenceDto {
  componentId: string;
  preferenceJson: string;
  updatedAt: string;
}

const STORAGE_PREFIX = 'finance_table_layout_v1';
const SCHEMA_VERSION = 1;
const DEFAULT_MIN_WIDTH = 64;
const MAX_WIDTH = 720;
const SAVE_DEBOUNCE_MS = 500;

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
    return { version: SCHEMA_VERSION, order: defaultOrder, widths, hidden: [] };
  }

  const candidate = raw as { order?: unknown; widths?: unknown; hidden?: unknown };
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

  const hidden: string[] = [];
  const hiddenSeen = new Set<string>();
  if (Array.isArray(candidate.hidden)) {
    for (const key of candidate.hidden) {
      const def = typeof key === 'string' ? defByKey.get(key) : undefined;
      if (def && !def.fixed && def.hideable !== false && !hiddenSeen.has(def.key)) {
        hidden.push(def.key);
        hiddenSeen.add(def.key);
      }
    }
  }

  return { version: SCHEMA_VERSION, order, widths, hidden };
}

@Injectable({ providedIn: 'root' })
export class TableLayoutService {
  private readonly authService = inject(AuthService);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly config = inject(ApiConfiguration, { optional: true });
  private readonly pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private storageKey(tableId: string): string {
    const user = this.authService.currentUser() as { id?: string | number; userId?: string | number; userName?: string } | null;
    const rawUser = user?.id ?? user?.userId ?? user?.userName ?? 'anonymous';
    return `${STORAGE_PREFIX}:${String(rawUser)}:${tableId}`;
  }

  private apiUrl(tableId: string): string | null {
    if (!this.http || !this.config?.rootUrl) return null;
    if (!this.authService.currentUser()) return null;
    return `${this.config.rootUrl}/api/user-preferences/${encodeURIComponent(tableId)}`;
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

  loadFromServer(tableId: string, defs: readonly TableColumnDef[]): Observable<TableLayoutState | null> {
    const url = this.apiUrl(tableId);
    if (!url || !this.http) return of(null);

    return this.http.get<UserPreferenceDto>(url).pipe(
      map(dto => {
        if (!dto?.preferenceJson) return null;
        const parsed = normalizeTableLayout(JSON.parse(dto.preferenceJson), defs);
        this.writeLocal(tableId, parsed);
        return parsed;
      }),
      catchError(() => of(null))
    );
  }

  save(tableId: string, state: TableLayoutState): void {
    const payload: TableLayoutState = { ...state, version: SCHEMA_VERSION };
    this.writeLocal(tableId, payload);
    this.scheduleServerSave(tableId, payload);
  }

  reset(tableId: string): void {
    const timer = this.pendingTimers.get(tableId);
    if (timer) {
      clearTimeout(timer);
      this.pendingTimers.delete(tableId);
    }

    try {
      localStorage.removeItem(this.storageKey(tableId));
    } catch {
      // Ignore storage security errors
    }

    const url = this.apiUrl(tableId);
    if (url && this.http) {
      this.http.delete(url).pipe(catchError(() => of(null))).subscribe();
    }
  }

  private writeLocal(tableId: string, state: TableLayoutState): void {
    try {
      localStorage.setItem(this.storageKey(tableId), JSON.stringify(state));
    } catch {
      // Ignore storage quota or security errors
    }
  }

  private scheduleServerSave(tableId: string, state: TableLayoutState): void {
    const url = this.apiUrl(tableId);
    if (!url || !this.http) return;

    const existing = this.pendingTimers.get(tableId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.pendingTimers.delete(tableId);
      const http = this.http;
      if (!http) return;
      http.put(url, { preferenceJson: JSON.stringify(state) })
        .pipe(catchError(() => of(null)))
        .subscribe();
    }, SAVE_DEBOUNCE_MS);

    this.pendingTimers.set(tableId, timer);
  }
}
