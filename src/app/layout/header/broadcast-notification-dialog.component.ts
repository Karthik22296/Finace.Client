import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ApiConfiguration } from '../../../api/api-configuration';
import { notificationCreateNotification } from '../../../api/fn/notification/notification-create-notification';
import { CreateNotificationRequest } from '../../../api/models/create-notification-request';
import { parseBlobJson } from '../../shared/utils/api-response.util';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'error';

interface NotificationTypeOption {
  value: NotificationSeverity;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-broadcast-notification-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Broadcast Notification</h2>
    <mat-dialog-content>
      <p class="dialog-lead">Post a notification alert with severity and optional destination link.</p>

      @if (errorMessage()) {
        <div class="dialog-error" role="alert">
          <mat-icon aria-hidden="true">error_outline</mat-icon>
          <span>{{ errorMessage() }}</span>
        </div>
      }

      <form [formGroup]="form" class="form-container" (ngSubmit)="submit()" id="broadcast-notification-form">
        <div class="form-row">
          <mat-form-field appearance="outline" class="full-width">
            <mat-label>Title</mat-label>
            <input matInput formControlName="title" maxlength="120" placeholder="e.g. Scheduled maintenance tonight" autocomplete="off" />
            <mat-hint align="end">{{ form.controls.title.value.length }}/120</mat-hint>
            @if (form.controls.title.hasError('required') || form.controls.title.hasError('pattern')) {
              <mat-error>A notification title is required.</mat-error>
            } @else if (form.controls.title.hasError('maxlength')) {
              <mat-error>Title must be 120 characters or fewer.</mat-error>
            }
          </mat-form-field>
        </div>

        <div class="form-row">
          <mat-form-field appearance="outline" class="full-width">
            <mat-label>Message</mat-label>
            <textarea
              matInput
              formControlName="message"
              rows="3"
              maxlength="500"
              placeholder="Write a concise update for users..."
            ></textarea>
            <mat-hint align="end">{{ form.controls.message.value.length }}/500</mat-hint>
            @if (form.controls.message.hasError('required') || form.controls.message.hasError('pattern')) {
              <mat-error>A notification message is required.</mat-error>
            } @else if (form.controls.message.hasError('maxlength')) {
              <mat-error>Message must be 500 characters or fewer.</mat-error>
            }
          </mat-form-field>
        </div>

        <div class="split-row">
          <mat-form-field appearance="outline" class="half-width">
            <mat-label>Type</mat-label>
            <mat-select formControlName="type">
              @for (option of typeOptions; track option.value) {
                <mat-option [value]="option.value">{{ option.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline" class="half-width">
            <mat-label>Link URL (optional)</mat-label>
            <input matInput formControlName="linkUrl" maxlength="500" placeholder="/collections/verify" autocomplete="off" />
            @if (form.controls.linkUrl.hasError('maxlength')) {
              <mat-error>Link URL must be 500 characters or fewer.</mat-error>
            }
          </mat-form-field>
        </div>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="isSubmitting()">Cancel</button>
      <button
        mat-flat-button
        color="primary"
        type="submit"
        form="broadcast-notification-form"
        class="action-button-with-spinner"
        [disabled]="form.invalid || isSubmitting()"
      >
        @if (isSubmitting()) {
          <mat-spinner diameter="16" class="btn-spinner"></mat-spinner>
        } @else {
          <mat-icon aria-hidden="true">send</mat-icon>
        }
        <span>{{ isSubmitting() ? 'Sending...' : 'Send Notification' }}</span>
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .dialog-lead {
      margin: 0 0 14px;
      font-size: 12.5px;
      color: var(--color-text-secondary, #64748b);
      line-height: 1.4;
    }

    .dialog-error {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-bottom: 14px;
      padding: 10px 12px;
      border-radius: var(--radius-sm, 6px);
      background: var(--color-danger-bg, #fef2f2);
      border: 1px solid var(--color-danger-border, #fecaca);
      color: var(--color-danger-text, #b91c1c);
      font-size: 12.5px;
      line-height: 1.4;
    }

    .dialog-error mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      flex-shrink: 0;
    }
  `]
})
export class BroadcastNotificationDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(MatDialogRef<BroadcastNotificationDialogComponent, boolean>);

  readonly typeOptions: readonly NotificationTypeOption[] = [
    { value: 'info', label: 'Info', icon: 'info' },
    { value: 'success', label: 'Success', icon: 'check_circle' },
    { value: 'warning', label: 'Warning', icon: 'warning_amber' },
    { value: 'error', label: 'Error', icon: 'error_outline' }
  ];

  readonly isSubmitting = signal(false);
  readonly errorMessage = signal('');

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(120)]],
    message: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(500)]],
    type: this.fb.nonNullable.control<NotificationSeverity>('info', [Validators.required]),
    linkUrl: ['', [Validators.maxLength(500)]]
  });

  submit(): void {
    const raw = this.form.getRawValue();
    const title = raw.title.trim();
    const message = raw.message.trim();
    const linkUrl = raw.linkUrl.trim();

    if (this.form.invalid || !title || !message || this.isSubmitting()) {
      this.form.markAllAsTouched();
      return;
    }

    const payload: CreateNotificationRequest = {
      title,
      message,
      type: raw.type,
      linkUrl: linkUrl || null
    };

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    notificationCreateNotification(this.http, this.config.rootUrl, { body: payload })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.dialogRef.close(true);
        },
        error: (err: unknown) => {
          this.isSubmitting.set(false);
          void this.resolveErrorMessage(err);
        }
      });
  }

  private async resolveErrorMessage(err: unknown): Promise<void> {
    const fallback = 'Unable to send notification. Please try again.';
    if (err instanceof HttpErrorResponse) {
      let payload: unknown = err.error;
      if (payload instanceof Blob) {
        try {
          payload = await parseBlobJson<{ message?: unknown; error?: unknown } | null>(payload, null);
        } catch {
          this.errorMessage.set(fallback);
          return;
        }
      }
      if (payload && typeof payload === 'object') {
        const record = payload as { message?: unknown; error?: unknown };
        if (typeof record.message === 'string' && record.message.trim()) {
          this.errorMessage.set(record.message);
          return;
        }
        if (typeof record.error === 'string' && record.error.trim()) {
          this.errorMessage.set(record.error);
          return;
        }
      }
    }
    this.errorMessage.set(fallback);
  }
}
