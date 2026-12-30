import { Injectable, computed, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class LoaderService {
  private readonly pendingCount = signal(0);
  readonly isLoading = computed(() => this.pendingCount() > 0);

  show(): void {
    this.pendingCount.update(count => count + 1);
  }

  hide(): void {
    this.pendingCount.update(count => (count > 0 ? count - 1 : 0));
  }
}
