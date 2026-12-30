import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

export type DrawerEntityType = 'customer' | 'loan';

export interface DrawerEntry {
  type: DrawerEntityType;
  id: number;
}

@Injectable({
  providedIn: 'root'
})
export class EntityDrawerService {
  private readonly router = inject(Router);
  private readonly stack = signal<DrawerEntry[]>([]);

  readonly isOpen = computed(() => this.stack().length > 0);
  readonly current = computed<DrawerEntry | null>(() => {
    const entries = this.stack();
    return entries.length > 0 ? entries[entries.length - 1] : null;
  });
  readonly canGoBack = computed(() => this.stack().length > 1);
  readonly fullPageUrl = computed<string | null>(() => {
    const entry = this.current();
    if (!entry) return null;
    return entry.type === 'customer' ? `/customers/${entry.id}` : `/loans/${entry.id}`;
  });
  readonly activeCustomerId = computed<number | null>(() => {
    const entry = this.current();
    return entry?.type === 'customer' ? entry.id : null;
  });
  readonly activeLoanId = computed<number | null>(() => {
    const entry = this.current();
    return entry?.type === 'loan' ? entry.id : null;
  });

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(() => {
        if (this.stack().length > 0) {
          this.close();
        }
      });
  }

  openCustomer(id: number, push = false): void {
    this.open('customer', id, push);
  }

  openLoan(id: number, push = false): void {
    this.open('loan', id, push);
  }

  back(): void {
    this.stack.update(entries => (entries.length > 1 ? entries.slice(0, -1) : entries));
  }

  close(): void {
    this.stack.set([]);
  }

  private open(type: DrawerEntityType, id: number, push: boolean): void {
    if (!Number.isInteger(id) || id <= 0) return;
    const entry: DrawerEntry = { type, id };
    this.stack.update(entries => {
      if (!push || entries.length === 0) {
        return [entry];
      }
      const top = entries[entries.length - 1];
      if (top.type === type && top.id === id) {
        return entries;
      }
      return [...entries, entry];
    });
  }
}
