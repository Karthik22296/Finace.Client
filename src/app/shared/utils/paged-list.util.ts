import { CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { DestroyRef, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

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

export function normalizePagedResponse<TRaw, TRow>(
  response: PagedListResponse<TRaw> | null | undefined,
  fallbackPage: number,
  mapItem: (item: TRaw) => TRow
): { rows: TRow[]; page: number; totalCount: number | null; hasMore: boolean } {
  const items = Array.isArray(response?.items) ? response.items : [];
  return {
    rows: items.map(mapItem),
    page: typeof response?.page === 'number' ? response.page : fallbackPage,
    totalCount: typeof response?.totalCount === 'number' ? response.totalCount : null,
    hasMore: Boolean(response?.hasMore)
  };
}

export interface PagedListOptions<TRaw, TRow> {
  http: HttpClient;
  destroyRef: DestroyRef;
  url: () => string;
  pageSize?: number;
  threshold?: number;
  fallbackError: string;
  mapItem: (item: TRaw) => TRow;
  getId: (row: TRow) => number;
  extraParams?: () => Record<string, string | number | null | undefined>;
  isFilterActive: () => boolean;
  onResetScroll?: () => void;
  onBindScroll?: () => void;
  onNotFound: () => void;
}

export class PagedListState<TRaw, TRow> {
  readonly isLoading = signal(true);
  readonly isLoadingMore = signal(false);
  readonly hasError = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly rows = signal<TRow[]>([]);
  readonly totalServerCount = signal<number | null>(null);
  readonly currentPage = signal(0);
  readonly hasMore = signal(false);
  readonly usingPagedEndpoint = signal(false);

  private activeSub: Subscription | null = null;
  private scrollSub: Subscription | null = null;
  private boundViewport: CdkVirtualScrollViewport | null = null;
  private readonly pageSize: number;
  private readonly threshold: number;

  constructor(private readonly opts: PagedListOptions<TRaw, TRow>) {
    this.pageSize = opts.pageSize ?? 100;
    this.threshold = opts.threshold ?? 25;
  }

  bindViewport(viewport: CdkVirtualScrollViewport | undefined): void {
    if (!viewport) return;
    this.boundViewport = viewport;
    this.scrollSub?.unsubscribe();
    this.scrollSub = viewport.scrolledIndexChange
      .pipe(takeUntilDestroyed(this.opts.destroyRef))
      .subscribe(index => {
        const renderedEnd = viewport.getRenderedRange().end;
        this.handleScroll(Math.max(index, renderedEnd));
      });
    this.scheduleViewportCheck();
  }

  private scheduleViewportCheck(): void {
    const vp = this.boundViewport;
    if (!vp) return;
    const run = () => vp.checkViewportSize();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, 0);
    }
  }

  cancel(): void {
    this.activeSub?.unsubscribe();
    this.activeSub = null;
  }

  destroy(): void {
    this.cancel();
    this.scrollSub?.unsubscribe();
    this.scrollSub = null;
  }

  handleScroll(position: number): void {
    if (!this.usingPagedEndpoint() || !this.hasMore() || this.isLoadingMore() || this.isLoading()) {
      return;
    }
    if (this.opts.isFilterActive()) {
      return;
    }
    const loaded = this.rows().length;
    if (loaded === 0) {
      return;
    }
    // Prefetch next page once user reaches 80% of the retrieved list (or within threshold fallback)
    const triggerAt = Math.min(Math.floor(loaded * 0.8), Math.max(0, loaded - this.threshold));
    if (position >= triggerAt) {
      this.loadNextPage();
    }
  }

  loadFirstPage(): void {
    this.cancel();
    this.isLoading.set(true);
    this.isLoadingMore.set(false);
    this.hasError.set(false);
    this.errorMessage.set(null);
    this.currentPage.set(0);
    this.hasMore.set(false);
    this.totalServerCount.set(null);
    this.usingPagedEndpoint.set(false);

    const params = buildPagedParams(1, this.pageSize, this.opts.extraParams?.());
    this.activeSub = this.opts.http
      .get<PagedListResponse<TRaw>>(this.opts.url(), { params })
      .pipe(takeUntilDestroyed(this.opts.destroyRef))
      .subscribe({
        next: response => {
          const slice = normalizePagedResponse(response, 1, this.opts.mapItem);
          this.usingPagedEndpoint.set(true);
          this.totalServerCount.set(slice.totalCount ?? slice.rows.length);
          this.currentPage.set(slice.page);
          this.hasMore.set(slice.hasMore);
          this.rows.set(slice.rows);
          this.isLoading.set(false);
          this.opts.onResetScroll?.();
          this.opts.onBindScroll?.();
          this.scheduleViewportCheck();
        },
        error: (err: unknown) => {
          if (err instanceof HttpErrorResponse && err.status === 404) {
            this.opts.onNotFound();
            return;
          }
          this.isLoading.set(false);
          this.hasError.set(true);
          this.errorMessage.set(extractErrorMessage(err, this.opts.fallbackError));
        }
      });
  }

  loadNextPage(): void {
    if (!this.usingPagedEndpoint() || !this.hasMore() || this.isLoadingMore() || this.isLoading()) {
      return;
    }

    const nextPage = this.currentPage() + 1;
    this.isLoadingMore.set(true);
    const params = buildPagedParams(nextPage, this.pageSize, this.opts.extraParams?.());

    this.opts.http
      .get<PagedListResponse<TRaw>>(this.opts.url(), { params })
      .pipe(takeUntilDestroyed(this.opts.destroyRef))
      .subscribe({
        next: response => {
          const slice = normalizePagedResponse(response, nextPage, this.opts.mapItem);
          this.rows.update(existing => appendUniqueRows(existing, slice.rows, this.opts.getId));
          this.currentPage.set(slice.page);
          if (slice.totalCount !== null) this.totalServerCount.set(slice.totalCount);
          this.hasMore.set(slice.hasMore);
          this.isLoadingMore.set(false);
          this.scheduleViewportCheck();
        },
        error: () => {
          this.isLoadingMore.set(false);
        }
      });
  }

  applyFallbackRows(items: TRow[]): void {
    this.usingPagedEndpoint.set(false);
    this.totalServerCount.set(items.length);
    this.hasMore.set(false);
    this.rows.set(items);
    this.isLoading.set(false);
    this.opts.onResetScroll?.();
  }

  applyError(err: unknown): void {
    this.isLoading.set(false);
    this.hasError.set(true);
    this.errorMessage.set(extractErrorMessage(err, this.opts.fallbackError));
  }
}
