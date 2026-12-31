import { HttpParams } from '@angular/common/http';

export interface PagedListResponse<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export function buildPagedParams(
  page: number,
  pageSize: number,
  extra?: Record<string, string | number | null | undefined>
): HttpParams {
  let params = new HttpParams()
    .set('page', String(page))
    .set('pageSize', String(pageSize));

  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value !== null && value !== undefined && value !== '') {
        params = params.set(key, String(value));
      }
    }
  }
  return params;
}

export function appendUniqueRows<TRow>(
  existing: readonly TRow[],
  incoming: readonly TRow[],
  getId: (row: TRow) => number
): TRow[] {
  const seen = new Set(existing.map(getId));
  const appended = incoming.filter(row => {
    const id = getId(row);
    if (id !== 0 && seen.has(id)) {
      return false;
    }
    seen.add(id);
    return true;
  });
  return [...existing, ...appended];
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  const serverMessage = (err as { error?: { message?: string } })?.error?.message;
  return typeof serverMessage === 'string' && serverMessage ? serverMessage : fallback;
}
