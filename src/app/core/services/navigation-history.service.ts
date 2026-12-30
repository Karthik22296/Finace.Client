import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class NavigationHistoryService {
  private readonly router = inject(Router);
  private readonly stack = signal<string[]>(this.initialStack());
  private goingBack = false;

  readonly previousUrl = computed<string | null>(() => {
    const entries = this.stack();
    return entries.length > 1 ? entries[entries.length - 2] : null;
  });

  readonly canGoBack = computed(() => this.stack().length > 1);

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(event => {
        const url = event.urlAfterRedirects || event.url;
        if (!url || url.startsWith('/login')) {
          return;
        }
        if (this.goingBack) {
          this.goingBack = false;
          return;
        }
        this.stack.update(entries => {
          if (entries.length > 0 && entries[entries.length - 1] === url) {
            return entries;
          }
          const next = [...entries, url];
          return next.length > 25 ? next.slice(-25) : next;
        });
      });
  }

  goBack(fallbackUrl = '/dashboard'): void {
    const entries = this.stack();
    if (entries.length > 1) {
      const target = entries[entries.length - 2];
      this.goingBack = true;
      this.stack.set(entries.slice(0, -1));
      void this.router.navigateByUrl(target).catch(() => {
        this.goingBack = false;
      });
      return;
    }
    void this.router.navigateByUrl(fallbackUrl);
  }

  private initialStack(): string[] {
    const url = this.router.url;
    if (!url || url === '/' || url.startsWith('/login')) {
      return [];
    }
    return [url];
  }
}
