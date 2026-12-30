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
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['login']);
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
});
