import { Injectable, OnDestroy, computed, signal } from '@angular/core';

export const LOADER_SHOW_DELAY_MS = 150;

@Injectable({
  providedIn: 'root'
})
export class LoaderService implements OnDestroy {
  private readonly pendingCount = signal(0);
  private readonly visible = signal(false);
  private showTimer: ReturnType<typeof setTimeout> | null = null;

  /** Immediate indicator of active HTTP requests. */
  readonly isLoading = computed(() => this.pendingCount() > 0);
  /** Delayed indicator used by the global progress bar to avoid flicker on fast requests. */
  readonly isBarVisible = this.visible.asReadonly();

  show(): void {
    this.pendingCount.update(count => count + 1);
    if (this.pendingCount() === 1 && !this.visible() && this.showTimer === null) {
      this.showTimer = setTimeout(() => {
        this.showTimer = null;
        if (this.pendingCount() > 0) {
          this.visible.set(true);
        }
      }, LOADER_SHOW_DELAY_MS);
    }
  }

  hide(): void {
    this.pendingCount.update(count => (count > 0 ? count - 1 : 0));
    if (this.pendingCount() === 0) {
      this.clearShowTimer();
      this.visible.set(false);
    }
  }

  ngOnDestroy(): void {
    this.clearShowTimer();
  }

  private clearShowTimer(): void {
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
  }
}
