import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

import { ApiConfiguration } from '../../../../api/api-configuration';
import { branchGetAll } from '../../../../api/fn/branch/branch-get-all';
import { customerUpdate } from '../../../../api/fn/customer/customer-update';
import { Branch } from '../../../../api/models/branch';
import { Customer } from '../../../../api/models/customer';
import { UpdateCustomerRequest } from '../../../../api/models/update-customer-request';
import { parseBlobJson } from '../../../shared/utils/api-response.util';

export type EditableCustomer = Customer & {
  shopAddress?: string | null;
  guarantorName?: string | null;
  guarantorMobile?: string | null;
  guarantorAddress?: string | null;
};

export type ExtendedUpdateCustomerRequest = UpdateCustomerRequest & {
  shopAddress?: string | null;
  guarantorName?: string | null;
  guarantorMobile?: string | null;
  guarantorAddress?: string | null;
};

export interface EditCustomerDialogData {
  customer: EditableCustomer;
}

export type EditCustomerDialogResult = EditableCustomer | true;

interface BranchOption {
  branchId: number;
  branchName: string;
}

const DEFAULT_GENDER_OPTIONS = ['Male', 'Female', 'Other'] as const;
const DEFAULT_OCCUPATION_OPTIONS = ['Individual', 'Self Employed', 'Business'] as const;
const DEFAULT_ID_PROOF_OPTIONS = [
  'Aadhaar Card',
  'PAN Card',
  'Voter ID',
  'Passport',
  'Driving License'
] as const;

function toDateInputValue(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function mergeOptions(defaults: readonly string[], current: string | null | undefined): string[] {
  const trimmed = (current ?? '').trim();
  if (!trimmed || defaults.includes(trimmed)) {
    return [...defaults];
  }
  return [trimmed, ...defaults];
}

async function extractHttpError(err: unknown, fallback: string): Promise<string> {
  if (!(err instanceof HttpErrorResponse)) {
    return fallback;
  }
  const body = err.error;
  if (body instanceof Blob) {
    try {
      const text = await body.text();
      if (text) {
        const parsed = JSON.parse(text) as { message?: string; error?: string; title?: string };
        if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message;
        if (typeof parsed.error === 'string' && parsed.error.trim()) return parsed.error;
        if (typeof parsed.title === 'string' && parsed.title.trim()) return parsed.title;
      }
    } catch {
      return fallback;
    }
  } else if (body && typeof body === 'object') {
    const record = body as { message?: unknown; error?: unknown; title?: unknown };
    if (typeof record.message === 'string' && record.message.trim()) return record.message;
    if (typeof record.error === 'string' && record.error.trim()) return record.error;
    if (typeof record.title === 'string' && record.title.trim()) return record.title;
  }
  return fallback;
}

@Component({
  selector: 'app-edit-customer-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSlideToggleModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Edit Customer</h2>
    <mat-dialog-content>
      <div class="form-container">
        @if (errorMessage()) {
          <div class="dialog-alert dialog-alert--error" role="alert">
            <mat-icon aria-hidden="true">error_outline</mat-icon>
            <span>{{ errorMessage() }}</span>
          </div>
        }

        @if (branchLoadError()) {
          <div class="dialog-alert dialog-alert--warn" role="status">
            <mat-icon aria-hidden="true">warning_amber</mat-icon>
            <span>{{ branchLoadError() }}</span>
          </div>
        }

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <p class="section-heading">Basic Details</p>

          <div class="form-row">
            <mat-form-field appearance="outline" class="full-width">
              <mat-label>Full Name</mat-label>
              <input matInput formControlName="fullName" maxlength="150" placeholder="Enter full name">
              @if (form.controls.fullName.hasError('required')) {
                <mat-error>Full name is required.</mat-error>
              } @else if (form.controls.fullName.hasError('pattern')) {
                <mat-error>Enter a valid name.</mat-error>
              } @else if (form.controls.fullName.hasError('minlength')) {
                <mat-error>Enter at least 2 characters.</mat-error>
              }
            </mat-form-field>
          </div>

          <div class="split-row form-row">
            <mat-form-field appearance="outline" class="half-width">
              <mat-label>Mobile Number</mat-label>
              <input matInput type="tel" inputmode="numeric" maxlength="10" formControlName="mobileNumber" placeholder="10-digit number">
              @if (form.controls.mobileNumber.hasError('required')) {
                <mat-error>Mobile number is required.</mat-error>
              } @else if (form.controls.mobileNumber.hasError('pattern')) {
                <mat-error>Enter a valid 10-digit mobile number.</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline" class="half-width">
              <mat-label>Alternate Number</mat-label>
              <input matInput type="tel" inputmode="numeric" maxlength="10" formControlName="alternateNumber" placeholder="Optional 10-digit">
              @if (form.controls.alternateNumber.hasError('pattern')) {
                <mat-error>Enter a valid 10-digit number.</mat-error>
              }
            </mat-form-field>
          </div>

          <div class="split-row form-row">
            <mat-form-field appearance="outline" class="half-width">
              <mat-label>Date of Birth</mat-label>
              <input matInput type="date" formControlName="dateOfBirth">
            </mat-form-field>

            <mat-form-field appearance="outline" class="half-width">
              <mat-label>Gender</mat-label>
              <mat-select formControlName="gender">
                <mat-option value="">Not specified</mat-option>
                @for (option of genderOptions(); track option) {
                  <mat-option [value]="option">{{ option }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>

          <div class="split-row form-row">
            <mat-form-field appearance="outline" class="half-width">
              <mat-label>Occupation Type</mat-label>
              <mat-select formControlName="occupationType">
                <mat-option value="">Not specified</mat-option>
                @for (option of occupationOptions(); track option) {
                  <mat-option [value]="option">{{ option }}</mat-option>
                }
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline" class="half-width">
              <mat-label>Branch</mat-label>
              <mat-select formControlName="branchId">
                @for (branch of branches(); track branch.branchId) {
                  <mat-option [value]="branch.branchId">{{ branch.branchName }}</mat-option>
                }
              </mat-select>
              @if (form.controls.branchId.hasError('required') || form.controls.branchId.hasError('min')) {
                <mat-error>Branch is required.</mat-error>
              }
            </mat-form-field>
          </div>

          <div class="form-row toggle-row">
            <mat-slide-toggle formControlName="isActive" color="primary">
              Customer Active
            </mat-slide-toggle>
            <span class="toggle-hint">Inactive customers are excluded from active field lists.</span>
          </div>

          <p class="section-heading">Identity &amp; Address</p>

          <div class="split-row form-row">
            <mat-form-field appearance="outline" class="half-width">
              <mat-label>ID Proof Type</mat-label>
              <mat-select formControlName="idProofType">
                <mat-option value="">Not specified</mat-option>
                @for (option of idProofOptions(); track option) {
                  <mat-option [value]="option">{{ option }}</mat-option>
                }
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline" class="half-width">
              <mat-label>ID Proof Number</mat-label>
              <input matInput formControlName="idProofNumber" maxlength="100" placeholder="Enter ID number">
            </mat-form-field>
          </div>

          <div class="form-row">
            <mat-form-field appearance="outline" class="full-width">
              <mat-label>Residential Address</mat-label>
              <textarea matInput formControlName="address" rows="2" maxlength="500" placeholder="House no., street, city, pincode"></textarea>
            </mat-form-field>
          </div>

          <div class="form-row">
            <mat-form-field appearance="outline" class="full-width">
              <mat-label>Shop / Business Address</mat-label>
              <textarea matInput formControlName="shopAddress" rows="2" maxlength="500" placeholder="Optional shop or business location"></textarea>
            </mat-form-field>
          </div>

          <p class="section-heading">Guarantor Details</p>

          <div class="split-row form-row">
            <mat-form-field appearance="outline" class="half-width">
              <mat-label>Guarantor Name</mat-label>
              <input matInput formControlName="guarantorName" maxlength="150" placeholder="Optional guarantor name">
            </mat-form-field>

            <mat-form-field appearance="outline" class="half-width">
              <mat-label>Guarantor Mobile</mat-label>
              <input matInput type="tel" inputmode="numeric" maxlength="10" formControlName="guarantorMobile" placeholder="Optional 10-digit">
              @if (form.controls.guarantorMobile.hasError('pattern')) {
                <mat-error>Enter a valid 10-digit mobile number.</mat-error>
              }
            </mat-form-field>
          </div>

          <div class="form-row">
            <mat-form-field appearance="outline" class="full-width">
              <mat-label>Guarantor Address</mat-label>
              <textarea matInput formControlName="guarantorAddress" rows="2" maxlength="500" placeholder="Optional guarantor address"></textarea>
            </mat-form-field>
          </div>
        </form>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="isSaving()" mat-dialog-close>Cancel</button>
      <button
        mat-flat-button
        color="primary"
        type="button"
        (click)="submit()"
        [disabled]="form.invalid || isSaving()">
        @if (isSaving()) {
          <mat-spinner diameter="16" class="inline-spinner"></mat-spinner>
          Saving…
        } @else {
          Save Changes
        }
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .full-width { width: 100%; }
    .half-width { flex: 1 1 0; min-width: 0; }

    .section-heading {
      margin: 12px 0 8px;
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--color-text-secondary, #64748b);
    }

    .section-heading:first-of-type {
      margin-top: 0;
    }

    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding: 6px 2px 10px;
    }

    .toggle-hint {
      font-size: 12px;
      color: var(--color-text-secondary, #64748b);
    }

    .dialog-alert {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 10px 12px;
      margin-bottom: 14px;
      border-radius: var(--radius-md, 8px);
      font-size: 12.5px;
      line-height: 1.4;
    }

    .dialog-alert mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      flex: 0 0 18px;
      margin-top: 1px;
    }

    .dialog-alert--error {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
    }

    .dialog-alert--warn {
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #92400e;
    }

    .inline-spinner {
      display: inline-block;
      margin-right: 6px;
      vertical-align: middle;
    }
  `]
})
export class EditCustomerDialogComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(
    MatDialogRef<EditCustomerDialogComponent, EditCustomerDialogResult>
  );
  readonly data = inject<EditCustomerDialogData>(MAT_DIALOG_DATA);

  readonly branches = signal<BranchOption[]>([]);
  readonly isLoadingBranches = signal(true);
  readonly branchLoadError = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly genderOptions = computed(() =>
    mergeOptions(DEFAULT_GENDER_OPTIONS, this.data.customer.gender)
  );
  readonly occupationOptions = computed(() =>
    mergeOptions(DEFAULT_OCCUPATION_OPTIONS, this.data.customer.occupationType)
  );
  readonly idProofOptions = computed(() =>
    mergeOptions(DEFAULT_ID_PROOF_OPTIONS, this.data.customer.idProofType)
  );

  readonly form = this.fb.nonNullable.group({
    fullName: [
      this.data.customer.fullName ?? '',
      [Validators.required, Validators.pattern(/\S/), Validators.minLength(2), Validators.maxLength(150)]
    ],
    mobileNumber: [
      this.data.customer.mobileNumber ?? '',
      [Validators.required, Validators.pattern(/^\d{10}$/)]
    ],
    alternateNumber: [
      this.data.customer.alternateNumber ?? '',
      [Validators.pattern(/^(\d{10})?$/)]
    ],
    address: [this.data.customer.address ?? '', [Validators.maxLength(500)]],
    dateOfBirth: [toDateInputValue(this.data.customer.dateOfBirth)],
    gender: [this.data.customer.gender ?? ''],
    occupationType: [this.data.customer.occupationType ?? ''],
    idProofType: [this.data.customer.idProofType ?? ''],
    idProofNumber: [this.data.customer.idProofNumber ?? '', [Validators.maxLength(100)]],
    branchId: [
      this.data.customer.branchId ?? 0,
      [Validators.required, Validators.min(1)]
    ],
    isActive: [this.data.customer.isActive ?? true],
    shopAddress: [this.data.customer.shopAddress ?? '', [Validators.maxLength(500)]],
    guarantorName: [this.data.customer.guarantorName ?? '', [Validators.maxLength(150)]],
    guarantorMobile: [
      this.data.customer.guarantorMobile ?? '',
      [Validators.pattern(/^(\d{10})?$/)]
    ],
    guarantorAddress: [this.data.customer.guarantorAddress ?? '', [Validators.maxLength(500)]]
  });

  ngOnInit(): void {
    this.loadBranches();
  }

  private loadBranches(): void {
    this.isLoadingBranches.set(true);
    this.branchLoadError.set(null);

    const currentBranchId = this.data.customer.branchId;
    const currentBranchName = this.data.customer.branch?.branchName;

    branchGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          try {
            const allBranches = await parseBlobJson<Branch[]>(response.body, []);
            const list: BranchOption[] = allBranches
              .filter(
                (branch): branch is Branch & { branchId: number } =>
                  branch.branchId !== undefined && (branch.isActive !== false || branch.branchId === currentBranchId)
              )
              .map(branch => ({ branchId: branch.branchId, branchName: branch.branchName }));
            if (currentBranchId && !list.some(b => b.branchId === currentBranchId)) {
              list.unshift({
                branchId: currentBranchId,
                branchName: currentBranchName || `Branch #${currentBranchId}`
              });
            }
            this.branches.set(list);
            if (!this.form.controls.branchId.value && list.length === 1) {
              this.form.controls.branchId.setValue(list[0].branchId);
            }
          } finally {
            this.isLoadingBranches.set(false);
          }
        },
        error: () => {
          if (currentBranchId) {
            this.branches.set([{
              branchId: currentBranchId,
              branchName: currentBranchName || `Branch #${currentBranchId}`
            }]);
          }
          this.branchLoadError.set('Unable to refresh branch list. You can keep the currently assigned branch.');
          this.isLoadingBranches.set(false);
        }
      });
  }

  submit(): void {
    if (this.isSaving()) {
      return;
    }

    const customerId = this.data.customer.customerId;
    if (!customerId) {
      this.errorMessage.set('Customer identifier is missing.');
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const payload: ExtendedUpdateCustomerRequest = {
      fullName: raw.fullName.trim(),
      mobileNumber: raw.mobileNumber.trim(),
      alternateNumber: raw.alternateNumber.trim() || null,
      address: raw.address.trim() || null,
      dateOfBirth: raw.dateOfBirth.trim() || null,
      gender: raw.gender.trim() || null,
      occupationType: raw.occupationType.trim() || null,
      idProofType: raw.idProofType.trim() || null,
      idProofNumber: raw.idProofNumber.trim() || null,
      branchId: Number(raw.branchId),
      isActive: raw.isActive,
      shopAddress: raw.shopAddress.trim() || null,
      guarantorName: raw.guarantorName.trim() || null,
      guarantorMobile: raw.guarantorMobile.trim() || null,
      guarantorAddress: raw.guarantorAddress.trim() || null
    };

    this.isSaving.set(true);
    this.errorMessage.set(null);

    customerUpdate(this.http, this.config.rootUrl, { id: customerId, body: payload })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          try {
            const updated = await parseBlobJson<EditableCustomer | null>(response.body, null);
            this.dialogRef.close(updated ?? true);
          } finally {
            this.isSaving.set(false);
          }
        },
        error: async err => {
          try {
            const message = await extractHttpError(err, 'Unable to update customer. Please check the details and try again.');
            this.errorMessage.set(message);
          } finally {
            this.isSaving.set(false);
          }
        }
      });
  }
}
