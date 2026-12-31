import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface ResetStaffPasswordDialogData {
  userId: string;
  fullName: string;
  email: string;
}

export interface ResetStaffPasswordDialogResult {
  newPassword: string;
  reason: string | null;
}

function passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
  const newPassword = control.get('newPassword')?.value as string | undefined;
  const confirmPassword = control.get('confirmPassword')?.value as string | undefined;
  if (!confirmPassword || newPassword === confirmPassword) {
    return null;
  }
  return { passwordMismatch: true };
}

@Component({
  selector: 'app-reset-staff-password-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule
  ],
  template: `
    <h2 mat-dialog-title>Reset Staff Password</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content class="dialog-content">
        <p class="dialog-subtitle">
          Set a new password for <strong>{{ data.fullName }}</strong>
          @if (data.email) {
            <span>({{ data.email }})</span>
          }
        </p>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>New Password</mat-label>
          <input
            matInput
            formControlName="newPassword"
            [type]="showPassword() ? 'text' : 'password'"
            placeholder="Min. 6 characters"
            autocomplete="new-password" />
          <button
            mat-icon-button
            matSuffix
            type="button"
            [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
            (click)="togglePasswordVisibility()">
            <mat-icon aria-hidden="true">{{ showPassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
          </button>
          @if (form.controls.newPassword.hasError('required')) {
            <mat-error>New password is required</mat-error>
          } @else if (form.controls.newPassword.hasError('minlength')) {
            <mat-error>Password must be at least 6 characters</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Confirm Password</mat-label>
          <input
            matInput
            formControlName="confirmPassword"
            [type]="showPassword() ? 'text' : 'password'"
            placeholder="Re-enter new password"
            autocomplete="new-password" />
          @if (form.controls.confirmPassword.hasError('required')) {
            <mat-error>Please confirm the new password</mat-error>
          }
        </mat-form-field>

        @if (form.hasError('passwordMismatch') && form.controls.confirmPassword.touched) {
          <p class="mismatch-error" role="alert">Passwords do not match.</p>
        }

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Reason (Optional)</mat-label>
          <input matInput formControlName="reason" placeholder="e.g. Forgot password" maxlength="200" />
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button color="primary" type="submit" [disabled]="form.invalid">
          Reset Password
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [`
    .dialog-content {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: min(400px, 80vw);
      padding-top: 8px;
    }

    .dialog-subtitle {
      margin: 0 0 4px;
      font-size: var(--text-sm, 13px);
      color: var(--color-text-secondary);
      line-height: 1.4;
    }

    .full-width {
      width: 100%;
    }

    .mismatch-error {
      margin: -6px 0 4px;
      font-size: var(--text-xs, 12px);
      color: var(--color-danger-text, #b91c1c);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ResetStaffPasswordDialogComponent {
  readonly data = inject<ResetStaffPasswordDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ResetStaffPasswordDialogComponent, ResetStaffPasswordDialogResult>);

  readonly showPassword = signal(false);

  readonly form = new FormGroup<{
    newPassword: FormControl<string>;
    confirmPassword: FormControl<string>;
    reason: FormControl<string>;
  }>(
    {
      newPassword: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(6)] }),
      confirmPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      reason: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] })
    },
    { validators: passwordMatchValidator }
  );

  togglePasswordVisibility(): void {
    this.showPassword.update(value => !value);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const reason = this.form.controls.reason.value.trim();
    this.dialogRef.close({
      newPassword: this.form.controls.newPassword.value,
      reason: reason || null
    });
  }
}
