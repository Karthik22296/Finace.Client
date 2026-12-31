import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { LoaderService } from '../../../core/services/loader.service';

@Component({
  selector: 'app-loader',
  standalone: true,
  imports: [MatProgressBarModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loaderService.isBarVisible()) {
      <div class="global-progress-track" role="progressbar" aria-label="Loading" aria-busy="true">
        <mat-progress-bar mode="indeterminate" class="global-progress-bar"></mat-progress-bar>
      </div>
    }
  `,
  styles: [`
    .global-progress-track {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
      z-index: 9999;
      pointer-events: none;
    }

    .global-progress-bar {
      height: 3px;
      --mdc-linear-progress-active-indicator-color: var(--color-primary, #111111);
      --mdc-linear-progress-track-color: var(--color-primary-light, #f1f5f9);
      --mdc-linear-progress-active-indicator-height: 3px;
      --mdc-linear-progress-track-height: 3px;
    }
  `]
})
export class LoaderComponent {
  readonly loaderService = inject(LoaderService);
}
