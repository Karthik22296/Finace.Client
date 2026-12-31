import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-skeleton-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="skeleton-detail"
      role="status"
      aria-busy="true"
      aria-live="polite"
      [attr.aria-label]="label()">
      <div class="skeleton-detail-header" aria-hidden="true">
        <span class="skeleton-block skeleton-circle skeleton-hero-avatar"></span>
        <div class="skeleton-detail-title-group">
          <span class="skeleton-block skeleton-line--lg skeleton-heading"></span>
          <span class="skeleton-block skeleton-line--sm skeleton-meta"></span>
        </div>
      </div>

      @if (showKpis()) {
        <div class="skeleton-kpi-grid" aria-hidden="true">
          @for (kpi of kpiItems; track kpi) {
            <div class="skeleton-card">
              <span class="skeleton-block skeleton-line--sm skeleton-kpi-label"></span>
              <span class="skeleton-block skeleton-line--lg skeleton-kpi-value"></span>
            </div>
          }
        </div>
      }

      <div class="skeleton-card-grid" aria-hidden="true">
        @for (card of cardItems(); track card) {
          <div class="skeleton-card skeleton-section-card">
            <span class="skeleton-block skeleton-line skeleton-card-title"></span>
            <span class="skeleton-block skeleton-line--sm skeleton-card-line"></span>
            <span class="skeleton-block skeleton-line--sm skeleton-card-line skeleton-card-line--short"></span>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .skeleton-detail {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 16px;
    }

    .skeleton-detail-header {
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .skeleton-hero-avatar {
      width: 48px;
      height: 48px;
    }

    .skeleton-detail-title-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex: 1 1 auto;
    }

    .skeleton-heading {
      width: min(260px, 65%);
    }

    .skeleton-meta {
      width: min(160px, 42%);
    }

    .skeleton-kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
    }

    .skeleton-card-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 14px;
    }

    .skeleton-card {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 16px;
      border: 1px solid var(--color-border, #e5e7eb);
      border-radius: var(--radius-card, 10px);
      background: var(--color-surface, #ffffff);
    }

    .skeleton-kpi-label {
      width: 55%;
    }

    .skeleton-kpi-value {
      width: 78%;
    }

    .skeleton-card-title {
      width: 45%;
    }

    .skeleton-card-line {
      width: 88%;
    }

    .skeleton-card-line--short {
      width: 62%;
    }
  `]
})
export class SkeletonDetailComponent {
  readonly cards = input(3);
  readonly showKpis = input(true);
  readonly label = input('Loading details');

  readonly kpiItems = [0, 1, 2, 3];
  readonly cardItems = computed(() =>
    Array.from({ length: Math.max(1, this.cards()) }, (_, index) => index)
  );
}
