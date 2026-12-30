import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { TableLayoutController } from '../utils/table-layout-controller';

@Component({
  selector: 'app-vtable-col-settings-menu',
  standalone: true,
  imports: [MatIconModule, MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="vtable-row-btn"
      [matMenuTriggerFor]="colSettingsMenu"
      aria-label="Table column settings"
      title="Column settings">
      <mat-icon aria-hidden="true">settings</mat-icon>
    </button>
    <mat-menu #colSettingsMenu="matMenu">
      <button
        mat-menu-item
        type="button"
        (click)="layout().resetAll()"
        [disabled]="!layout().isCustomized()">
        <mat-icon aria-hidden="true">restart_alt</mat-icon>
        <span>Reset columns</span>
      </button>
    </mat-menu>
  `
})
export class VtableColSettingsMenuComponent {
  readonly layout = input.required<TableLayoutController>();
}
