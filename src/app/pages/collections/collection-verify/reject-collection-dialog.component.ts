import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 'app-reject-collection-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Reject Collection</h2>
    <mat-dialog-content>
      <p>Provide a reason for rejecting this collection. The reason will be saved with the review action.</p>
      <form [formGroup]="form">
        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Reason for rejection</mat-label>
          <textarea matInput formControlName="reason" rows="3" maxlength="500" placeholder="Explain why this collection is being rejected"></textarea>
          @if (form.controls.reason.hasError('required')) {
            <mat-error>A rejection reason is required.</mat-error>
          }
          @if (form.controls.reason.hasError('pattern')) {
            <mat-error>Enter a reason containing at least one non-space character.</mat-error>
          }
          @if (form.controls.reason.hasError('maxlength')) {
            <mat-error>Reason must be 500 characters or fewer.</mat-error>
          }
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" type="button" (click)="submit()" [disabled]="form.invalid">Reject Collection</button>
    </mat-dialog-actions>
  `
})
export class RejectCollectionDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<RejectCollectionDialogComponent>);

  form = this.fb.group({
    reason: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(500)]]
  });

  submit(): void {
    const reason = this.form.controls.reason.value?.trim();
    if (this.form.invalid || !reason) {
      this.form.markAllAsTouched();
      return;
    }
    this.dialogRef.close(reason);
  }
}
