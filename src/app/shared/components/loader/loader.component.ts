import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { LoaderService } from '../../../core/services/loader.service';

@Component({
  selector: 'app-loader',
  standalone: true,
  imports: [MatProgressSpinnerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loaderService.isLoading()) {
      <output class="global-loader-overlay" aria-live="polite" aria-label="Loading">
        <mat-spinner diameter="40"></mat-spinner>
      </output>
    }
  `,
  styles: [`
    .global-loader-overlay {
      position: fixed;
      inset: 0;
      background: rgba(255, 255, 255, 0.65);
      backdrop-filter: blur(1px);
      z-index: 9999;
      display: flex;
      align-items: center;
      justify-content: center;
    }
  `]
})
export class LoaderComponent {
  readonly loaderService = inject(LoaderService);
}
