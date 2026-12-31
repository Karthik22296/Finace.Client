import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { FeatureFlagsService, UpdateServiceFlagsRequest } from '../../../core/services/feature-flags.service';
import { ToastService } from '../../../core/services/toast.service';
import { extractHttpErrorMessage } from '../../../shared/utils/api-response.util';

interface ServiceFlagMeta {
  key: keyof UpdateServiceFlagsRequest;
  title: string;
  description: string;
  badge: string;
}

const SERVICE_FLAG_ITEMS: readonly ServiceFlagMeta[] = [
  {
    key: 'enableReceipts',
    title: 'Collection Receipts',
    description: 'Enable printable thermal receipts and one-tap WhatsApp sharing on collection rows.',
    badge: 'Free'
  },
  {
    key: 'enableRouteCover',
    title: 'Routes & Cover Agents',
    description: 'Enable collection route management and temporary cover agent assignments.',
    badge: 'Core'
  },
  {
    key: 'enableEodHandover',
    title: 'EOD Cash Handover',
    description: 'Enable daily cash handover submissions and manager verification workflows.',
    badge: 'Core'
  },
  {
    key: 'enableEmailPasswordReset',
    title: 'Email Password Reset',
    description: 'Send self-service password reset instructions via configured SMTP provider.',
    badge: 'Optional'
  },
  {
    key: 'enableSmsNotifications',
    title: 'SMS Notifications',
    description: 'Enable outbound SMS alerts for payments, reminders, and overdue loans.',
    badge: 'Add-On'
  },
  {
    key: 'enableWhatsAppNotifications',
    title: 'WhatsApp Business API',
    description: 'Enable automated WhatsApp Business messages (in addition to free share links).',
    badge: 'Add-On'
  },
  {
    key: 'enableOfflineMode',
    title: 'Offline Collection Mode',
    description: 'Enable offline queueing and background sync for field collection devices.',
    badge: 'Planned'
  }
];

@Component({
  selector: 'app-services-settings',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule
  ],
  template: `
    <form class="services-panel" [formGroup]="form" (ngSubmit)="save()">
      <div class="services-header">
        <div>
          <h3 class="section-title">Add-Ons &amp; Services</h3>
          <p class="services-subtitle">Enable or disable optional platform features globally (SuperAdmin only).</p>
        </div>
        <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
          <mat-icon aria-hidden="true">save</mat-icon>
          {{ saving() ? 'Saving...' : 'Save Services' }}
        </button>
      </div>

      @if (saveError()) {
        <div class="services-error" role="alert">{{ saveError() }}</div>
      }

      <div class="services-list">
        @for (item of flagItems; track item.key) {
          <div class="service-row">
            <div class="service-copy">
              <div class="service-title-row">
                <span class="service-title">{{ item.title }}</span>
                <span class="status-pill status-pill--neutral">{{ item.badge }}</span>
              </div>
              <p class="service-desc">{{ item.description }}</p>
            </div>
            <mat-slide-toggle
              [formControlName]="item.key"
              [attr.aria-label]="'Toggle ' + item.title">
            </mat-slide-toggle>
          </div>
        }
      </div>
    </form>
  `,
  styles: [`
    .services-panel {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 20px;
    }

    .services-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 12px;
    }

    .services-subtitle,
    .service-desc {
      margin: 4px 0 0;
      font-size: var(--text-sm, 13px);
      color: var(--color-text-secondary);
    }

    .services-error {
      padding: 10px 14px;
      border-radius: var(--radius-sm, 6px);
      border: 1px solid #fecaca;
      background: #fef2f2;
      color: #b91c1c;
      font-size: var(--text-sm, 13px);
    }

    .services-list {
      display: flex;
      flex-direction: column;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md, 10px);
      overflow: hidden;
    }

    .service-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--color-border);
    }

    .service-row:last-child {
      border-bottom: none;
    }

    .service-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .service-title {
      font-weight: 600;
      color: var(--color-text);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ServicesSettingsComponent implements OnInit {
  private readonly flagsService = inject(FeatureFlagsService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly flagItems = SERVICE_FLAG_ITEMS;
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);

  readonly form = new FormGroup<{
    enableReceipts: FormControl<boolean>;
    enableSmsNotifications: FormControl<boolean>;
    enableWhatsAppNotifications: FormControl<boolean>;
    enableEmailPasswordReset: FormControl<boolean>;
    enableRouteCover: FormControl<boolean>;
    enableEodHandover: FormControl<boolean>;
    enableOfflineMode: FormControl<boolean>;
  }>({
    enableReceipts: new FormControl(true, { nonNullable: true }),
    enableSmsNotifications: new FormControl(false, { nonNullable: true }),
    enableWhatsAppNotifications: new FormControl(false, { nonNullable: true }),
    enableEmailPasswordReset: new FormControl(false, { nonNullable: true }),
    enableRouteCover: new FormControl(true, { nonNullable: true }),
    enableEodHandover: new FormControl(true, { nonNullable: true }),
    enableOfflineMode: new FormControl(false, { nonNullable: true })
  });

  ngOnInit(): void {
    this.flagsService.loadFlags()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(flags => {
        this.form.patchValue({
          enableReceipts: flags.enableReceipts,
          enableSmsNotifications: flags.enableSmsNotifications,
          enableWhatsAppNotifications: flags.enableWhatsAppNotifications,
          enableEmailPasswordReset: flags.enableEmailPasswordReset,
          enableRouteCover: flags.enableRouteCover,
          enableEodHandover: flags.enableEodHandover,
          enableOfflineMode: flags.enableOfflineMode
        });
      });
  }

  save(): void {
    this.saving.set(true);
    this.saveError.set(null);

    const payload: UpdateServiceFlagsRequest = this.form.getRawValue();
    this.flagsService.updateFlags(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.success('Service flags updated.');
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const msg = extractHttpErrorMessage(err, 'Failed to save service flags.');
          this.saveError.set(msg);
          this.toast.error(msg);
        }
      });
  }
}
