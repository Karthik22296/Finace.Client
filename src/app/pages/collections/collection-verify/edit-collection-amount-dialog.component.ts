import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';

export interface EditCollectionAmountDialogData {
  collectionId: number;
  customerName: string;
  loanNumber: string;
  currentAmount: number;
}

export interface EditCollectionAmountDialogResult {
  amount: number;
  reason: string;
}

function normalizeAmountText(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value).trim() : '';
  }
  return '';
}

function positiveCurrencyValidator(control: AbstractControl<string | number | null>): ValidationErrors | null {
  const raw = normalizeAmountText(control.value);
  if (!raw) {
    return null;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return { invalidFormat: true };
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? null : { minAmount: true };
}

function differentAmountValidator(currentAmount: number) {
  const currentCents = Math.round(currentAmount * 100);
  return (control: AbstractControl<string | number | null>): ValidationErrors | null => {
    const raw = normalizeAmountText(control.value);
    if (!raw || !/^\d+(\.\d{1,2})?$/.test(raw)) {
      return null;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }
    return Math.round(parsed * 100) === currentCents ? { unchanged: true } : null;
  };
}

@Component({
  selector: 'app-edit-collection-amount-dialog',
  standalone: true,
  imports: [
    CurrencyPipe,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Edit Collection Amount</h2>
    <mat-dialog-content>
      <div class="form-container">
        <p class="dialog-meta text-muted">
          <strong class="dialog-meta-primary">{{ data.customerName }}</strong>
          · {{ data.loanNumber }}
          · Current: <span class="tabular-nums font-semibold dialog-meta-primary">{{ data.currentAmount | currency:'INR':'symbol':'1.2-2' }}</span>
        </p>

        <form [formGroup]="form" (ngSubmit)="submit()">
          <div class="form-row">
            <mat-form-field appearance="outline" class="full-width">
              <mat-label>New amount (₹)</mat-label>
              <input
                matInput
                type="number"
                min="0.01"
                step="0.01"
                inputmode="decimal"
                formControlName="amount"
                class="tabular-nums"
                placeholder="0.00">
              @if (form.controls.amount.hasError('required')) {
                <mat-error>Amount is required.</mat-error>
              } @else if (form.controls.amount.hasError('invalidFormat') || form.controls.amount.hasError('minAmount')) {
                <mat-error>Enter a valid amount greater than zero (up to 2 decimals).</mat-error>
              } @else if (form.controls.amount.hasError('unchanged')) {
                <mat-error>Enter an amount different from the current value.</mat-error>
              }
            </mat-form-field>
          </div>

          <div class="form-row">
            <mat-form-field appearance="outline" class="full-width">
              <mat-label>Reason for adjustment</mat-label>
              <textarea
                matInput
                formControlName="reason"
                rows="3"
                maxlength="500"
                placeholder="Explain why the collected amount is being adjusted"></textarea>
              @if (form.controls.reason.hasError('required')) {
                <mat-error>A reason for the adjustment is required.</mat-error>
              } @else if (form.controls.reason.hasError('pattern')) {
                <mat-error>Enter a reason containing at least one non-space character.</mat-error>
              } @else if (form.controls.reason.hasError('maxlength')) {
                <mat-error>Reason must be 500 characters or fewer.</mat-error>
              }
            </mat-form-field>
          </div>
        </form>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancel</button>
      <button
        mat-flat-button
        color="primary"
        type="button"
        (click)="submit()"
        [disabled]="form.invalid">
        Save Amount
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .dialog-meta {
      margin: 0 0 14px;
      font-size: 12.5px;
      line-height: 1.4;
    }

    .dialog-meta-primary {
      color: var(--color-text, #111111);
    }
  `]
})
export class EditCollectionAmountDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(
    MatDialogRef<EditCollectionAmountDialogComponent, EditCollectionAmountDialogResult>
  );
  readonly data = inject<EditCollectionAmountDialogData>(MAT_DIALOG_DATA);

  readonly form = this.fb.group({
    amount: this.fb.control<string | number | null>(
      this.data.currentAmount > 0 ? this.data.currentAmount.toFixed(2) : null,
      [
        Validators.required,
        positiveCurrencyValidator,
        differentAmountValidator(this.data.currentAmount)
      ]
    ),
    reason: this.fb.nonNullable.control(
      '',
      [Validators.required, Validators.pattern(/\S/), Validators.maxLength(500)]
    )
  });

  submit(): void {
    const rawAmount = normalizeAmountText(this.form.controls.amount.value);
    const reason = this.form.controls.reason.value.trim();
    const amount = Number(rawAmount);

    if (this.form.invalid || !Number.isFinite(amount) || amount <= 0 || !reason) {
      this.form.markAllAsTouched();
      return;
    }

    this.dialogRef.close({ amount, reason });
  }
}
