import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { finalize } from 'rxjs/operators';

import { ApiConfiguration } from '../../../../api/api-configuration';

export interface ReverseCollectionDialogData {
  collectionId: number;
  collectionCode?: string;
  customerName: string;
  loanNumber: string;
  amountPaid: number;
}

export interface ReverseCollectionResponse {
  message?: string;
}

function trimmedMinLengthValidator(minLength: number) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const trimmed = control.value.trim();
    if (!trimmed) {
      return null;
    }
    return trimmed.length < minLength ? { trimmedMinLength: { requiredLength: minLength } } : null;
  };
}

function extractReverseError(err: unknown, fallback: string): string {
  if (!(err instanceof HttpErrorResponse)) {
    return fallback;
  }
  const body = err.error;
  if (body && typeof body === 'object') {
    const record = body as { error?: unknown; message?: unknown; title?: unknown };
    if (typeof record.error === 'string' && record.error.trim()) return record.error;
    if (typeof record.message === 'string' && record.message.trim()) return record.message;
    if (typeof record.title === 'string' && record.title.trim()) return record.title;
  } else if (typeof body === 'string' && body.trim()) {
    return body;
  }
  return fallback;
}

@Component({
  selector: 'app-reverse-collection-dialog',
  standalone: true,
  imports: [
    CurrencyPipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Reverse Approved Collection</h2>
    <mat-dialog-content>
      <div class="form-container">
        <p class="dialog-meta text-muted">
          <strong class="dialog-meta-primary">{{ data.customerName }}</strong>
          · {{ data.loanNumber }}
          @if (data.collectionCode) {
            <span> · <span class="tabular-nums">{{ data.collectionCode }}</span></span>
          }
          · <span class="tabular-nums font-semibold dialog-meta-primary">{{ data.amountPaid | currency:'INR':'symbol':'1.2-2' }}</span>
        </p>

        <div class="dialog-alert dialog-alert--audit" role="note">
          <mat-icon aria-hidden="true">policy</mat-icon>
          <span>
            <strong>Immutable Maker-Checker Reversal:</strong> Reversing an approved payment does not delete the original record.
            It creates an <strong>immutable offsetting ledger entry</strong>, restores the loan balance, and permanently logs your reason in the audit trail.
          </span>
        </div>

        @if (errorMessage()) {
          <div class="dialog-alert dialog-alert--error" role="alert">
            <mat-icon aria-hidden="true">error_outline</mat-icon>
            <span>{{ errorMessage() }}</span>
          </div>
        }

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="form-row">
            <mat-form-field appearance="outline" class="full-width">
              <mat-label>Reason for reversal</mat-label>
              <textarea
                matInput
                formControlName="reason"
                rows="3"
                maxlength="300"
                placeholder="Explain why this approved collection is being reversed"></textarea>
              <mat-hint align="end" class="tabular-nums">{{ reasonLength() }} / 300</mat-hint>
              @if (form.controls.reason.hasError('required')) {
                <mat-error>A reversal reason is required.</mat-error>
              } @else if (form.controls.reason.hasError('pattern')) {
                <mat-error>Enter a reason containing at least one non-space character.</mat-error>
              } @else if (form.controls.reason.hasError('trimmedMinLength')) {
                <mat-error>Reason must be at least 3 characters.</mat-error>
              } @else if (form.controls.reason.hasError('maxlength')) {
                <mat-error>Reason must be 300 characters or fewer.</mat-error>
              }
            </mat-form-field>
          </div>
        </form>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="isSaving()" mat-dialog-close>Cancel</button>
      <button
        mat-flat-button
        color="warn"
        type="button"
        (click)="submit()"
        [disabled]="form.invalid || isSaving()">
        @if (isSaving()) {
          <mat-spinner diameter="16" class="inline-spinner"></mat-spinner>
          Reversing…
        } @else {
          Reverse Collection
        }
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .full-width { width: 100%; }

    .dialog-meta {
      margin: 0 0 12px;
      font-size: 12.5px;
      line-height: 1.4;
    }

    .dialog-meta-primary {
      color: var(--color-text, #111111);
    }

    .dialog-alert {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 10px 12px;
      margin-bottom: 14px;
      border-radius: var(--radius-md, 8px);
      font-size: 12.5px;
      line-height: 1.45;
    }

    .dialog-alert mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      flex: 0 0 18px;
      margin-top: 1px;
    }

    .dialog-alert--audit {
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #92400e;
    }

    .dialog-alert--error {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
    }

    .inline-spinner {
      display: inline-block;
      margin-right: 6px;
      vertical-align: middle;
    }
  `]
})
export class ReverseCollectionDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(
    MatDialogRef<ReverseCollectionDialogComponent, boolean>
  );
  readonly data = inject<ReverseCollectionDialogData>(MAT_DIALOG_DATA);

  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    reason: [
      '',
      [
        Validators.required,
        Validators.pattern(/\S/),
        trimmedMinLengthValidator(3),
        Validators.maxLength(300)
      ]
    ]
  });

  private readonly reasonValue = toSignal(this.form.controls.reason.valueChanges, {
    initialValue: this.form.controls.reason.value
  });

  readonly reasonLength = computed(() => this.reasonValue().length);

  submit(): void {
    if (this.isSaving()) {
      return;
    }

    const reason = this.form.controls.reason.value.trim();
    if (this.form.invalid || reason.length < 3) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);

    this.http
      .post<ReverseCollectionResponse>(
        `${this.config.rootUrl}/api/collections/${this.data.collectionId}/reverse`,
        { reason }
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSaving.set(false))
      )
      .subscribe({
        next: () => {
          this.dialogRef.close(true);
        },
        error: err => {
          this.errorMessage.set(
            extractReverseError(err, 'Failed to reverse collection. Please try again.')
          );
        }
      });
  }
}
