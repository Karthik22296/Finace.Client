import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { branchGetAll } from '../../../../api/fn/branch/branch-get-all';
import { CompanyConfigService, HolidayCalendarDto } from '../../../core/services/company-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { parseBlobJson } from '../../../shared/utils/api-response.util';

interface BranchOption {
  branchId: number;
  branchName: string;
  isActive: boolean;
}

interface HolidayRowView extends HolidayCalendarDto {
  scopeLabel: string;
  isCompanyWide: boolean;
}

interface CreateHolidayPayload {
  holidayDate: string;
  name: string;
  branchId: number | null;
}

function todayLocalDate(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function toLocalDateString(value: Date | string | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

@Component({
  selector: 'app-holidays-settings',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    MatDatepickerModule,
    MatNativeDateModule
  ],
  templateUrl: './holidays-settings.component.html',
  styleUrl: './holidays-settings.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HolidaysSettingsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly fb = inject(FormBuilder);
  private readonly companyConfig = inject(CompanyConfigService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly branches = signal<BranchOption[]>([]);
  readonly branchesError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly deletingId = signal<number | null>(null);
  readonly confirmingDeleteId = signal<number | null>(null);

  readonly scheduleUsesHolidays = computed(
    () => this.companyConfig.settings()?.collectionScheduleMode === 'SkipSundaysAndHolidays'
  );

  private readonly branchNameMap = computed(() => {
    const map = new Map<number, string>();
    for (const branch of this.branches()) {
      map.set(branch.branchId, branch.branchName);
    }
    return map;
  });

  readonly holidayRows = computed<HolidayRowView[]>(() => {
    const holidays = this.companyConfig.activeConfig()?.holidays ?? [];
    const branchMap = this.branchNameMap();
    return holidays
      .filter(h => h.isActive !== false)
      .slice()
      .sort((a, b) => a.holidayDate.localeCompare(b.holidayDate))
      .map(h => ({
        ...h,
        isCompanyWide: h.branchId == null,
        scopeLabel: h.branchId == null
          ? 'Company-wide'
          : (branchMap.get(h.branchId) ?? `Branch #${h.branchId}`)
      }));
  });

  readonly holidayForm = this.fb.group({
    holidayDate: this.fb.control<Date | string | null>(todayLocalDate(), [Validators.required]),
    name: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(120)]),
    branchId: this.fb.control<number | null>(null)
  });

  ngOnInit(): void {
    const businessDate = this.companyConfig.activeConfig()?.currentBusinessDate;
    if (businessDate) {
      this.holidayForm.controls.holidayDate.setValue(parseLocalDate(businessDate));
    }
    this.loadBranches();
  }

  loadBranches(): void {
    this.branchesError.set(null);
    branchGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const data = await parseBlobJson<BranchOption[]>(response.body, []);
          this.branches.set(Array.isArray(data) ? data : []);
        },
        error: () => {
          this.branchesError.set('Branch list unavailable — company-wide holidays can still be added.');
        }
      });
  }

  addHoliday(): void {
    if (this.holidayForm.invalid) {
      this.holidayForm.markAllAsTouched();
      this.toast.error('Please enter a valid holiday date and name.');
      return;
    }

    const raw = this.holidayForm.getRawValue();
    const name = raw.name.trim();
    if (!name) {
      this.holidayForm.controls.name.setErrors({ required: true });
      this.toast.error('Holiday name is required.');
      return;
    }

    const holidayDate = toLocalDateString(raw.holidayDate);
    if (!holidayDate) {
      this.holidayForm.controls.holidayDate.setErrors({ required: true });
      this.toast.error('Please enter a valid holiday date and name.');
      return;
    }

    const payload: CreateHolidayPayload = {
      holidayDate,
      name,
      branchId: raw.branchId
    };

    this.saving.set(true);
    this.http.post<HolidayCalendarDto>(`${this.config.rootUrl}/api/config/holidays`, payload)
      .pipe(
        switchMap(() => this.companyConfig.loadActiveConfig()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.holidayForm.controls.name.setValue('');
          this.holidayForm.controls.name.markAsPristine();
          this.holidayForm.controls.name.markAsUntouched();
          this.toast.success(`Holiday "${name}" added.`);
        },
        error: async (err: unknown) => {
          this.saving.set(false);
          this.toast.error(await this.readErrorMessage(err, 'Failed to add holiday.'));
        }
      });
  }

  requestDelete(holidayId: number): void {
    this.confirmingDeleteId.set(holidayId);
  }

  cancelDelete(): void {
    this.confirmingDeleteId.set(null);
  }

  confirmDelete(holiday: HolidayRowView): void {
    this.deletingId.set(holiday.holidayCalendarId);
    this.http.delete<void>(`${this.config.rootUrl}/api/config/holidays/${holiday.holidayCalendarId}`)
      .pipe(
        switchMap(() => this.companyConfig.loadActiveConfig()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.deletingId.set(null);
          this.confirmingDeleteId.set(null);
          this.toast.success(`Holiday "${holiday.name}" removed.`);
        },
        error: async (err: unknown) => {
          this.deletingId.set(null);
          this.toast.error(await this.readErrorMessage(err, 'Failed to remove holiday.'));
        }
      });
  }

  private async readErrorMessage(err: unknown, fallback: string): Promise<string> {
    if (err instanceof HttpErrorResponse) {
      if (err.error instanceof Blob) {
        const parsed = await parseBlobJson<{ error?: string; message?: string } | null>(err.error, null);
        if (parsed?.message) return parsed.message;
        if (parsed?.error) return parsed.error;
      } else if (typeof err.error === 'object' && err.error !== null) {
        const body = err.error as { error?: string; message?: string };
        if (body.message) return body.message;
        if (body.error) return body.error;
      }
      if (err.status === 403) {
        return 'You do not have permission to manage this holiday scope.';
      }
    }
    return fallback;
  }
}
