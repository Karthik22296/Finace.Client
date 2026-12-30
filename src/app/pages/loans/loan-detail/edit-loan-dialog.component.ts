import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

import { ApiConfiguration } from '../../../../api/api-configuration';
import { loanUpdate } from '../../../../api/fn/loan/loan-update';
import { Loan } from '../../../../api/models/loan';
import { parseBlobJson } from '../../../shared/utils/api-response.util';

export interface EditLoanDialogData {
  loan: Loan;
  customerName?: string;
}

export type EditLoanDialogResult = Loan | true;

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
  selector: 'app-edit-loan-dialog',
  standalone: true,
  imports: [
    CurrencyPipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Edit Loan</h2>
    <mat-dialog-content>
      <div class="form-container">
        <p class="dialog-meta text-muted">
          <strong class="dialog-meta-primary tabular-nums">{{ data.loan.loanNumber }}</strong>
          @if (data.customerName) {
            <span> · {{ data.customerName }}</span>
          }
          · Balance:
          <span class="tabular-nums font-semibold dialog-meta-primary">
            {{ remainingBalance | currency:'INR':'symbol':'1.2-2' }}
          </span>
        </p>

        @if (errorMessage()) {
          <div class="dialog-alert dialog-alert--error" role="alert">
            <mat-icon aria-hidden="true">error_outline</mat-icon>
            <span>{{ errorMessage() }}</span>
          </div>
        }

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="form-row">
            <mat-form-field appearance="outline" class="full-width">
              <mat-label>Daily Due Amount (₹)</mat-label>
              <input
                matInput
                type="number"
                min="1"
                step="1"
                inputmode="decimal"
                formControlName="dailyDueAmount"
                class="tabular-nums"
                placeholder="Enter daily due amount">
              @if (form.controls.dailyDueAmount.hasError('required')) {
                <mat-error>Daily due amount is required.</mat-error>
              } @else if (form.controls.dailyDueAmount.hasError('min')) {
                <mat-error>Daily due amount must be at least ₹1.</mat-error>
              }
            </mat-form-field>
          </div>

          <div class="form-row toggle-row">
            <mat-slide-toggle formControlName="isClosed" color="primary">
              Loan Closed
            </mat-slide-toggle>
            <span class="toggle-hint">Closed loans no longer accept new collections.</span>
          </div>

          @if (isClosingWithBalance()) {
            <div class="dialog-alert dialog-alert--warn" role="status">
              <mat-icon aria-hidden="true">warning_amber</mat-icon>
              <span>
                This loan still has an outstanding balance of
                <strong class="tabular-nums">{{ remainingBalance | currency:'INR':'symbol':'1.2-2' }}</strong>.
                Confirm settlement or write-off before closing.
              </span>
            </div>
          }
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

    .dialog-meta {
      margin: 0 0 14px;
      font-size: 12.5px;
      line-height: 1.4;
    }

    .dialog-meta-primary {
      color: var(--color-text, #111111);
    }

    .toggle-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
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
      margin-bottom: 12px;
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
export class EditLoanDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(
    MatDialogRef<EditLoanDialogComponent, EditLoanDialogResult>
  );
  readonly data = inject<EditLoanDialogData>(MAT_DIALOG_DATA);

  readonly remainingBalance = Number(this.data.loan.balanceAmount ?? 0);
  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    dailyDueAmount: [
      Number(this.data.loan.dailyDueAmount ?? 0),
      [Validators.required, Validators.min(1)]
    ],
    isClosed: [Boolean(this.data.loan.isClosed)]
  });

  private readonly isClosedValue = toSignal(this.form.controls.isClosed.valueChanges, {
    initialValue: this.form.controls.isClosed.value
  });

  readonly isClosingWithBalance = computed(
    () => this.isClosedValue() && this.remainingBalance > 0
  );

  submit(): void {
    if (this.isSaving()) {
      return;
    }

    const loanId = this.data.loan.loanId;
    if (!loanId) {
      this.errorMessage.set('Loan identifier is missing.');
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const dailyDueAmount = Number(raw.dailyDueAmount);
    if (!Number.isFinite(dailyDueAmount) || dailyDueAmount < 1) {
      this.form.controls.dailyDueAmount.markAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);

    loanUpdate(this.http, this.config.rootUrl, {
      id: loanId,
      body: {
        dailyDueAmount,
        isClosed: raw.isClosed
      }
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          try {
            const updated = await parseBlobJson<Loan | null>(response.body, null);
            this.dialogRef.close(updated ?? true);
          } finally {
            this.isSaving.set(false);
          }
        },
        error: async err => {
          try {
            const message = await extractHttpError(err, 'Unable to update loan. Please try again.');
            this.errorMessage.set(message);
          } finally {
            this.isSaving.set(false);
          }
        }
      });
  }
}
