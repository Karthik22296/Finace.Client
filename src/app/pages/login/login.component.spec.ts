import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { CompanyBrandingService } from '../../core/services/company-branding.service';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let auth: jasmine.SpyObj<AuthService>;
  let router: Router;
  let routeSnapshot: { queryParams: Record<string, unknown> };
  let fixture: ReturnType<typeof TestBed.createComponent<LoginComponent>>;
  let component: LoginComponent;

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['login', 'forgotPassword', 'resetPassword']);
    routeSnapshot = { queryParams: {} };
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: ActivatedRoute, useValue: { snapshot: routeSnapshot } }
      ]
    });
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
  });

  it('requires both username and password before attempting login', () => {
    component.onSubmit();
    expect(component.loginForm.invalid).toBeTrue();
    expect(auth.login).not.toHaveBeenCalled();
    expect(component.isLoading).toBeFalse();
  });

  it('toggles password visibility', () => {
    expect(component.showPassword).toBeFalse();
    component.togglePasswordVisibility();
    expect(component.showPassword).toBeTrue();
    component.togglePasswordVisibility();
    expect(component.showPassword).toBeFalse();
  });

  it('logs in and redirects to a safe return URL', () => {
    component.loginForm.setValue({ username: 'user', password: 'secret' });
    routeSnapshot.queryParams['returnUrl'] = '/customers/25';
    auth.login.and.returnValue(of(true));

    component.onSubmit();

    expect(auth.login).toHaveBeenCalledWith('user', 'secret');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/customers/25');
    expect(component.isLoading).toBeFalse();
    expect(component.error).toBe('');
  });

  it('falls back to the dashboard for protocol-relative return URLs', () => {
    component.loginForm.setValue({ username: 'user', password: 'secret' });
    routeSnapshot.queryParams['returnUrl'] = '//external.example';
    auth.login.and.returnValue(of(true));

    component.onSubmit();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/dashboard');
  });

  it('falls back to the dashboard for colon or backslash return URLs', () => {
    component.loginForm.setValue({ username: 'user', password: 'secret' });
    routeSnapshot.queryParams['returnUrl'] = '/customers:external';
    auth.login.and.returnValue(of(true));
    component.onSubmit();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/dashboard');

    (router.navigateByUrl as jasmine.Spy).calls.reset();
    routeSnapshot.queryParams['returnUrl'] = '/\\external';
    component.onSubmit();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/dashboard');
  });

  it('shows a friendly error and stops loading when login fails', () => {
    component.loginForm.setValue({ username: 'user', password: 'wrong' });
    auth.login.and.returnValue(throwError(() => new Error('unauthorized')));

    component.onSubmit();

    expect(component.error).toBe('Invalid credentials. Please try again.');
    expect(component.isLoading).toBeFalse();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('exposes configured company branding with safe defaults', () => {
    const branding = TestBed.inject(CompanyBrandingService);
    branding.resetBranding();
    expect(component.brandLogo()).toBeNull();
    expect(component.brandName()).toBe('Daily Finance');
    expect(component.brandTagline()).toBe('Empowering Dreams. Enriching Lives.');

    branding.saveBranding({
      companyName: 'Karpagam Finance',
      tagline: 'Trusted Growth',
      logoDataUrl: 'https://cdn.example.com/logo.png'
    });
    expect(component.brandLogo()).toBe('https://cdn.example.com/logo.png');
    expect(component.brandName()).toBe('Karpagam Finance');
    expect(component.brandTagline()).toBe('Trusted Growth');
    branding.resetBranding();
  });

  it('switches to forgot password view, pre-fills identifier, and shows generic confirmation', () => {
    component.loginForm.controls.username.setValue('agent@finance.test');
    auth.forgotPassword.and.returnValue(of({ message: 'Instructions sent if account exists.' }));

    component.openForgotPassword();
    expect(component.authView()).toBe('forgot');
    expect(component.forgotForm.controls.identifier.value).toBe('agent@finance.test');

    component.onForgotPasswordSubmit();
    expect(auth.forgotPassword).toHaveBeenCalledWith('agent@finance.test');
    expect(component.recoveryLoading()).toBeFalse();
    expect(component.recoveryMessage()).toBe('Instructions sent if account exists.');
  });

  it('shows generic confirmation message even when forgot password request errors', () => {
    component.openForgotPassword();
    component.forgotForm.controls.identifier.setValue('unknown@finance.test');
    auth.forgotPassword.and.returnValue(throwError(() => new Error('network error')));

    component.onForgotPasswordSubmit();

    expect(component.recoveryLoading()).toBeFalse();
    expect(component.recoveryMessage()).toBe(
      'If an account matches the provided details, password reset instructions have been sent.'
    );
  });

  it('validates and submits password reset form then returns to login view', () => {
    component.openResetPassword();
    component.resetForm.setValue({ identifier: 'agent@finance.test', token: 'tok', newPassword: '123' });
    component.onResetPasswordSubmit();
    expect(auth.resetPassword).not.toHaveBeenCalled();

    component.resetForm.setValue({ identifier: 'agent@finance.test', token: 'valid-token', newPassword: 'newpassword123' });
    auth.resetPassword.and.returnValue(of({ message: 'Password has been reset successfully.' }));

    component.onResetPasswordSubmit();

    expect(auth.resetPassword).toHaveBeenCalledWith('agent@finance.test', 'valid-token', 'newpassword123');
    expect(component.authView()).toBe('login');
    expect(component.loginForm.controls.username.value).toBe('agent@finance.test');
    expect(component.recoveryMessage()).toBe('Password has been reset successfully.');
  });

  it('shows error when password reset fails', () => {
    component.openResetPassword();
    component.resetForm.setValue({ identifier: 'agent@finance.test', token: 'bad-token', newPassword: 'newpassword123' });
    auth.resetPassword.and.returnValue(throwError(() => new Error('invalid token')));

    component.onResetPasswordSubmit();

    expect(component.authView()).toBe('reset');
    expect(component.recoveryLoading()).toBeFalse();
    expect(component.recoveryError()).toBe('Unable to reset password. Please check your token and try again.');
  });

  it('extracts message and errors array from HttpErrorResponse on password reset failure', () => {
    component.openResetPassword();
    component.resetForm.setValue({ identifier: 'agent@finance.test', token: 'bad-token', newPassword: 'newpassword123' });

    auth.resetPassword.and.returnValue(throwError(() => new HttpErrorResponse({ error: { message: 'Token expired.' } })));
    component.onResetPasswordSubmit();
    expect(component.recoveryError()).toBe('Token expired.');

    auth.resetPassword.and.returnValue(throwError(() => new HttpErrorResponse({ error: { errors: ['Invalid token.', 'Request a new one.'] } })));
    component.onResetPasswordSubmit();
    expect(component.recoveryError()).toBe('Invalid token. Request a new one.');

    auth.resetPassword.and.returnValue(throwError(() => new HttpErrorResponse({ error: { errors: [] } })));
    component.onResetPasswordSubmit();
    expect(component.recoveryError()).toBe('Unable to reset password. Please check your token and try again.');
  });

  it('toggles reset password visibility and pre-fills identifier when opening reset view', () => {
    expect(component.showResetPassword()).toBeFalse();
    component.toggleResetPasswordVisibility();
    expect(component.showResetPassword()).toBeTrue();

    component.forgotForm.controls.identifier.setValue('  forgot@finance.test  ');
    component.openResetPassword();
    expect(component.resetForm.controls.identifier.value).toBe('forgot@finance.test');

    component.recoveryMessage.set('temp');
    component.backToLogin();
    expect(component.authView()).toBe('login');
    expect(component.recoveryMessage()).toBe('');
  });

  it('validates invalid and whitespace-only forgot-password submissions and uses default messages', () => {
    component.openForgotPassword();
    component.forgotForm.controls.identifier.setValue('');
    component.onForgotPasswordSubmit();
    expect(auth.forgotPassword).not.toHaveBeenCalled();

    component.forgotForm.controls.identifier.setValue('   ');
    component.onForgotPasswordSubmit();
    expect(component.forgotForm.controls.identifier.value).toBe('');
    expect(auth.forgotPassword).not.toHaveBeenCalled();

    component.forgotForm.controls.identifier.setValue('agent@finance.test');
    auth.forgotPassword.and.returnValue(of({ message: '   ' }));
    component.onForgotPasswordSubmit();
    expect(component.recoveryMessage()).toBe(
      'If an account matches the provided details, password reset instructions have been sent.'
    );

    component.openResetPassword();
    component.resetForm.setValue({ identifier: 'agent@finance.test', token: 'tok', newPassword: 'newpassword123' });
    auth.resetPassword.and.returnValue(of({ message: '' }));
    component.onResetPasswordSubmit();
    expect(component.recoveryMessage()).toBe(
      'Password has been reset successfully. Please sign in with your new password.'
    );
  });
});
