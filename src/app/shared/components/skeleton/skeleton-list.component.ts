import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-skeleton-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="skeleton-list"
      role="status"
      aria-busy="true"
      aria-live="polite"
      [attr.aria-label]="label()">
      @for (row of rowItems(); track row) {
        <div class="skeleton-list-row" aria-hidden="true">
          @if (showAvatar()) {
            <span class="skeleton-block skeleton-circle skeleton-avatar"></span>
          }
          <div class="skeleton-list-text">
            <span class="skeleton-block skeleton-line skeleton-title"></span>
            <span class="skeleton-block skeleton-line--sm skeleton-subtitle"></span>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .skeleton-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
    }

    .skeleton-list-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border: 1px solid var(--color-border-light, #f1f5f9);
      border-radius: var(--radius-md, 8px);
      background: var(--color-surface, #ffffff);
    }

    .skeleton-avatar {
      width: 30px;
      height: 30px;
    }

    .skeleton-list-text {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }

    .skeleton-title {
      width: 68%;
    }

    .skeleton-subtitle {
      width: 44%;
    }
  `]
})
export class SkeletonListComponent {
  readonly rows = input(4);
  readonly showAvatar = input(true);
  readonly label = input('Loading list items');

  readonly rowItems = computed(() =>
    Array.from({ length: Math.max(1, this.rows()) }, (_, index) => index)
  );
}
