import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { licenseActivate } from '../../../../api/fn/license/license-activate';
import { licenseGetCurrent } from '../../../../api/fn/license/license-get-current';
import { licenseRenew } from '../../../../api/fn/license/license-renew';
import { CompanyConfigService } from '../../../core/services/company-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { parseBlobJson } from '../../../shared/utils/api-response.util';

export interface LicenseResponseDto {
  licenseId: number;
  instituteName: string;
  licenseKey: string;
  startDate: string;
  expiryDate: string;
  status: string;
  maxUsers: number;
  maxBranches: number;
  daysRemaining: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
}

function todayLocalDate(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function addLocalYears(date: Date, years: number): Date {
  return new Date(date.getFullYear() + years, date.getMonth(), date.getDate());
}

function toLocalDateString(value: Date | string | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

@Component({
  selector: 'app-license-settings',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatDatepickerModule,
    MatNativeDateModule
  ],
  templateUrl: './license-settings.component.html',
  styleUrl: './license-settings.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LicenseSettingsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly fb = inject(FormBuilder);
  private readonly companyConfig = inject(CompanyConfigService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(false);
  readonly savingActivate = signal(false);
  readonly savingRenew = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly license = signal<LicenseResponseDto | null>(null);

  readonly statusLabel = computed(() => {
    const lic = this.license();
    if (!lic) return 'Not Configured';
    if (lic.isExpired || lic.status === 'Expired') return 'Expired';
    if (lic.status === 'Suspended') return 'Suspended';
    if (lic.isExpiringSoon) return 'Expiring Soon';
    return 'Active';
  });

  readonly statusPillClass = computed(() => {
    const label = this.statusLabel();
    if (label === 'Active') return 'status-pill status-pill--dot status-pill--green';
    if (label === 'Expiring Soon') return 'status-pill status-pill--dot status-pill--yellow';
    if (label === 'Expired') return 'status-pill status-pill--dot status-pill--red';
    return 'status-pill status-pill--dot status-pill--neutral';
  });

  readonly activateForm = this.fb.nonNullable.group({
    instituteName: ['', [Validators.required, Validators.maxLength(200)]],
    licenseKey: ['', [Validators.required, Validators.maxLength(100)]],
    startDate: this.fb.control<Date | string | null>(todayLocalDate(), Validators.required),
    expiryDate: this.fb.control<Date | string | null>(addLocalYears(todayLocalDate(), 1), Validators.required),
    maxUsers: [50, [Validators.required, Validators.min(1), Validators.max(10000)]],
    maxBranches: [10, [Validators.required, Validators.min(1), Validators.max(1000)]]
  });

  readonly renewForm = this.fb.nonNullable.group({
    newLicenseKey: ['', [Validators.required, Validators.maxLength(100)]],
    newExpiryDate: this.fb.control<Date | string | null>(addLocalYears(todayLocalDate(), 1), Validators.required)
  });

  ngOnInit(): void {
    const defaultName = this.companyConfig.settings()?.companyName?.trim();
    if (defaultName) {
      this.activateForm.patchValue({ instituteName: defaultName });
    }
    this.loadLicense();
  }

  loadLicense(): void {
    this.loading.set(true);
    this.loadError.set(null);

    licenseGetCurrent(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const data = await parseBlobJson<LicenseResponseDto | null>(response.body, null);
          this.license.set(data);
          if (data?.instituteName) {
            this.activateForm.patchValue({ instituteName: data.instituteName });
          }
          this.loading.set(false);
        },
        error: async (err: unknown) => {
          this.loading.set(false);
          if (err instanceof HttpErrorResponse && err.status === 404) {
            this.license.set(null);
            return;
          }
          this.loadError.set(await this.readErrorMessage(err, 'Unable to load license information.'));
        }
      });
  }

  activateLicense(): void {
    if (this.activateForm.invalid) {
      this.activateForm.markAllAsTouched();
      this.toast.error('Please fill in all required license details.');
      return;
    }

    const raw = this.activateForm.getRawValue();
    const startDate = toLocalDateString(raw.startDate);
    const expiryDate = toLocalDateString(raw.expiryDate);
    if (!startDate || !expiryDate) {
      this.toast.error('Please fill in all required license details.');
      return;
    }
    if (expiryDate < startDate) {
      this.toast.error('Expiry date must be on or after the start date.');
      return;
    }

    this.savingActivate.set(true);
    licenseActivate(this.http, this.config.rootUrl, {
      body: {
        instituteName: raw.instituteName.trim(),
        licenseKey: raw.licenseKey.trim(),
        startDate: `${startDate}T00:00:00.000Z`,
        expiryDate: `${expiryDate}T23:59:59.000Z`,
        maxUsers: Number(raw.maxUsers),
        maxBranches: Number(raw.maxBranches)
      }
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const data = await parseBlobJson<LicenseResponseDto | null>(response.body, null);
          this.license.set(data);
          this.savingActivate.set(false);
          this.activateForm.patchValue({ licenseKey: '' });
          this.toast.success('License activated successfully.');
        },
        error: async (err: unknown) => {
          this.savingActivate.set(false);
          this.toast.error(await this.readErrorMessage(err, 'Failed to activate license.'));
        }
      });
  }

  renewLicense(): void {
    if (this.renewForm.invalid) {
      this.renewForm.markAllAsTouched();
      this.toast.error('Please enter a new license key and expiry date.');
      return;
    }

    const raw = this.renewForm.getRawValue();
    const newExpiryDate = toLocalDateString(raw.newExpiryDate);
    if (!newExpiryDate) {
      this.toast.error('Please enter a new license key and expiry date.');
      return;
    }
    this.savingRenew.set(true);
    licenseRenew(this.http, this.config.rootUrl, {
      body: {
        newLicenseKey: raw.newLicenseKey.trim(),
        newExpiryDate: `${newExpiryDate}T23:59:59.000Z`
      }
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const data = await parseBlobJson<LicenseResponseDto | null>(response.body, null);
          this.license.set(data);
          this.savingRenew.set(false);
          this.renewForm.patchValue({ newLicenseKey: '' });
          this.toast.success('License renewed successfully.');
        },
        error: async (err: unknown) => {
          this.savingRenew.set(false);
          this.toast.error(await this.readErrorMessage(err, 'Failed to renew license.'));
        }
      });
  }

  private async readErrorMessage(err: unknown, fallback: string): Promise<string> {
    if (err instanceof HttpErrorResponse) {
      if (err.error instanceof Blob) {
        try {
          const parsed = await parseBlobJson<{ error?: string; message?: string } | null>(err.error, null);
          if (parsed?.error) return parsed.error;
          if (parsed?.message) return parsed.message;
        } catch {
          return fallback;
        }
      } else if (typeof err.error === 'object' && err.error !== null) {
        const body = err.error as { error?: string; message?: string };
        if (body.error) return body.error;
        if (body.message) return body.message;
      }
    }
    return fallback;
  }
}
