import { Component, inject, computed, signal, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatIconModule } from '@angular/material/icon';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/services/auth.service';
import { CompanyBrandingService } from '../../core/services/company-branding.service';

export type LoginAuthView = 'login' | 'forgot' | 'reset';

const DEFAULT_FORGOT_MESSAGE = 'If an account matches the provided details, password reset instructions have been sent.';
const DEFAULT_RESET_MESSAGE = 'Password has been reset successfully. Please sign in with your new password.';

function extractApiError(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    const body: unknown = err.error;
    if (typeof body === 'object' && body !== null) {
      const record = body as { message?: string; errors?: string[] };
      if (record.message) return record.message;
      if (Array.isArray(record.errors) && record.errors.length > 0) {
        return record.errors.join(' ');
      }
    }
  }
  return fallback;
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatProgressSpinnerModule,
    MatIconModule
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoginComponent {
  private authService = inject(AuthService);
  private brandingService = inject(CompanyBrandingService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  readonly brandLogo = computed(() => this.brandingService.branding().logoDataUrl);
  readonly brandName = computed(() => this.brandingService.branding().companyName.trim() || 'Daily Finance');
  readonly brandTagline = computed(
    () => this.brandingService.branding().tagline.trim() || 'Empowering Dreams. Enriching Lives.'
  );

  readonly authView = signal<LoginAuthView>('login');
  readonly recoveryLoading = signal(false);
  readonly recoveryError = signal('');
  readonly recoveryMessage = signal('');
  readonly showResetPassword = signal(false);

  loginForm = new FormGroup<{
    username: FormControl<string>;
    password: FormControl<string>;
  }>({
    username: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] })
  });

  forgotForm = new FormGroup<{
    identifier: FormControl<string>;
  }>({
    identifier: new FormControl('', { nonNullable: true, validators: [Validators.required] })
  });

  resetForm = new FormGroup<{
    identifier: FormControl<string>;
    token: FormControl<string>;
    newPassword: FormControl<string>;
  }>({
    identifier: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    token: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    newPassword: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(6)] })
  });

  isLoading = false;
  error = '';
  showPassword = false;
  currentYear = new Date().getFullYear();

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  toggleResetPasswordVisibility(): void {
    this.showResetPassword.update(value => !value);
  }

  openForgotPassword(): void {
    const username = this.loginForm.controls.username.value.trim();
    if (username) {
      this.forgotForm.controls.identifier.setValue(username);
    }
    this.error = '';
    this.recoveryError.set('');
    this.recoveryMessage.set('');
    this.authView.set('forgot');
  }

  openResetPassword(): void {
    const identifier = this.forgotForm.controls.identifier.value.trim() || this.loginForm.controls.username.value.trim();
    if (identifier) {
      this.resetForm.controls.identifier.setValue(identifier);
    }
    this.recoveryError.set('');
    this.recoveryMessage.set('');
    this.authView.set('reset');
  }

  backToLogin(clearMessage = true): void {
    this.error = '';
    this.recoveryError.set('');
    if (clearMessage) {
      this.recoveryMessage.set('');
    }
    this.authView.set('login');
  }

  onForgotPasswordSubmit(): void {
    if (this.forgotForm.invalid) {
      this.forgotForm.markAllAsTouched();
      return;
    }

    const identifier = this.forgotForm.controls.identifier.value.trim();
    if (!identifier) {
      this.forgotForm.controls.identifier.setValue('');
      this.forgotForm.controls.identifier.markAsTouched();
      return;
    }

    this.recoveryLoading.set(true);
    this.recoveryError.set('');
    this.recoveryMessage.set('');

    this.authService.forgotPassword(identifier)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          this.recoveryLoading.set(false);
          this.recoveryMessage.set(response?.message?.trim() || DEFAULT_FORGOT_MESSAGE);
        },
        error: () => {
          this.recoveryLoading.set(false);
          this.recoveryMessage.set(DEFAULT_FORGOT_MESSAGE);
        }
      });
  }

  onResetPasswordSubmit(): void {
    if (this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      return;
    }

    const identifier = this.resetForm.controls.identifier.value.trim();
    const token = this.resetForm.controls.token.value.trim();
    const newPassword = this.resetForm.controls.newPassword.value;

    this.recoveryLoading.set(true);
    this.recoveryError.set('');
    this.recoveryMessage.set('');

    this.authService.resetPassword(identifier, token, newPassword)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          this.recoveryLoading.set(false);
          this.loginForm.controls.username.setValue(identifier);
          this.loginForm.controls.password.setValue('');
          this.resetForm.reset({ identifier: '', token: '', newPassword: '' });
          this.recoveryMessage.set(response?.message?.trim() || DEFAULT_RESET_MESSAGE);
          this.backToLogin(false);
        },
        error: (err: unknown) => {
          this.recoveryLoading.set(false);
          this.recoveryError.set(extractApiError(err, 'Unable to reset password. Please check your token and try again.'));
        }
      });
  }

  onSubmit(): void {
    if (this.loginForm.valid) {
      this.isLoading = true;
      this.error = '';

      const username = this.loginForm.controls.username.value;
      const password = this.loginForm.controls.password.value;

      this.authService.login(username, password)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            const rawReturnUrl = this.route.snapshot.queryParams['returnUrl'];
            const safeReturnUrl = typeof rawReturnUrl === 'string' &&
              rawReturnUrl.startsWith('/') &&
              !rawReturnUrl.startsWith('//') &&
              !rawReturnUrl.includes(':') &&
              !rawReturnUrl.includes('\\')
                ? rawReturnUrl
                : '/dashboard';
            void this.router.navigateByUrl(safeReturnUrl);
          },
          error: () => {
            this.error = 'Invalid credentials. Please try again.';
            this.isLoading = false;
            this.cdr.markForCheck();
          },
          complete: () => {
            this.isLoading = false;
            this.cdr.markForCheck();
          }
        });
    }
  }
}
