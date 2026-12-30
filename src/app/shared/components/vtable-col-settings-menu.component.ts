import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { TableLayoutController } from '../utils/table-layout-controller';

@Component({
  selector: 'app-vtable-col-settings-menu',
  standalone: true,
  imports: [MatCheckboxModule, MatDividerModule, MatIconModule, MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .col-menu-header {
      padding: 6px 14px 4px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--color-text-secondary, #64748b);
    }
    .col-toggle-item {
      display: flex;
      align-items: center;
      padding: 0 12px;
      min-height: 34px;
    }
  `],
  template: `
    <button
      type="button"
      class="vtable-row-btn"
      [matMenuTriggerFor]="colSettingsMenu"
      aria-label="Table column settings"
      title="Show/hide or reset columns">
      <mat-icon aria-hidden="true">settings</mat-icon>
    </button>
    <mat-menu #colSettingsMenu="matMenu">
      <div class="col-menu-header">Columns</div>
      @for (col of layout().toggleableColumns; track col.key) {
        <div class="col-toggle-item" (click)="$event.stopPropagation()">
          <mat-checkbox
            [checked]="!layout().isHidden(col.key)"
            (change)="layout().toggleColumn(col.key)">
            {{ col.label }}
          </mat-checkbox>
        </div>
      }
      <mat-divider></mat-divider>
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
