import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-skeleton-table',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="skeleton-table"
      role="status"
      aria-busy="true"
      aria-live="polite"
      [attr.aria-label]="label()">
      @if (showHeader()) {
        <div class="skeleton-table-row skeleton-table-row--header" aria-hidden="true">
          @for (col of columnItems(); track col) {
            <span class="skeleton-block skeleton-line--sm skeleton-cell"></span>
          }
        </div>
      }
      @for (row of rowItems(); track row) {
        <div class="skeleton-table-row" aria-hidden="true">
          @for (col of columnItems(); track col) {
            <span
              class="skeleton-block skeleton-line skeleton-cell"
              [class.skeleton-cell--wide]="col === 1"></span>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .skeleton-table {
      display: flex;
      flex-direction: column;
      width: 100%;
      padding: 4px 0;
    }

    .skeleton-table-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
      gap: 14px;
      align-items: center;
      padding: 13px 16px;
      border-bottom: 1px solid var(--color-border-light, #f1f5f9);
    }

    .skeleton-table-row--header {
      padding: 11px 16px;
      background: var(--color-header, #f3f4f6);
      border-bottom: 1px solid var(--color-border, #e5e7eb);
    }

    .skeleton-cell {
      width: 72%;
    }

    .skeleton-cell--wide {
      width: 90%;
    }
  `]
})
export class SkeletonTableComponent {
  readonly columns = input(6);
  readonly rows = input(8);
  readonly showHeader = input(true);
  readonly label = input('Loading table data');

  readonly columnItems = computed(() =>
    Array.from({ length: Math.max(1, this.columns()) }, (_, index) => index)
  );

  readonly rowItems = computed(() =>
    Array.from({ length: Math.max(1, this.rows()) }, (_, index) => index)
  );
}
