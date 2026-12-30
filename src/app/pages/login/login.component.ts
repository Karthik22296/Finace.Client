import { Component, inject, computed, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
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

  loginForm = new FormGroup<{
    username: FormControl<string>;
    password: FormControl<string>;
  }>({
    username: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] })
  });

  isLoading = false;
  error = '';
  showPassword = false;
  currentYear = new Date().getFullYear();

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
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
