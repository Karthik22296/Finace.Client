import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { authGuard } from './auth.guard';
import { Observable, of, throwError } from 'rxjs';
import { AuthGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let auth: jasmine.SpyObj<AuthService>;
  let router: Router;
  const state = { url: '/reports?period=month' } as RouterStateSnapshot;

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', [
      'hasValidToken', 'hasRefreshToken', 'isTokenExpired', 'refreshToken'
    ]);
    TestBed.configureTestingModule({
      providers: [AuthGuard, provideRouter([]), { provide: AuthService, useValue: auth }]
    });
    guard = TestBed.inject(AuthGuard);
    router = TestBed.inject(Router);
  });

  it('allows navigation when the access token is valid', () => {
    auth.hasValidToken.and.returnValue(true);
    expect(guard.canActivate({} as ActivatedRouteSnapshot, state)).toBeTrue();
    expect(auth.refreshToken).not.toHaveBeenCalled();
  });

  it('refreshes an expired access token when a refresh token exists', (done) => {
    auth.hasValidToken.and.returnValue(false);
    auth.hasRefreshToken.and.returnValue(true);
    auth.isTokenExpired.and.returnValue(true);
    auth.refreshToken.and.returnValue(of('new-token'));

    const result = guard.canActivate({} as ActivatedRouteSnapshot, state);
    (result as Observable<boolean | UrlTree>).subscribe(value => {
      expect(value).toBeTrue();
      done();
    });
  });

  it('redirects to login with the requested return URL when refresh fails', (done) => {
    auth.hasValidToken.and.returnValue(false);
    auth.hasRefreshToken.and.returnValue(true);
    auth.isTokenExpired.and.returnValue(true);
    auth.refreshToken.and.returnValue(throwError(() => new Error('refresh failed')));

    const result = guard.canActivate({} as ActivatedRouteSnapshot, state);
    (result as Observable<boolean | UrlTree>).subscribe(value => {
      expect(value instanceof UrlTree).toBeTrue();
      expect(router.serializeUrl(value as UrlTree)).toContain('returnUrl=%2Freports');
      done();
    });
  });

  it('redirects to login when no usable refresh token exists', () => {
    auth.hasValidToken.and.returnValue(false);
    auth.hasRefreshToken.and.returnValue(false);

    const result = guard.canActivate({} as ActivatedRouteSnapshot, state) as UrlTree;
    expect(router.serializeUrl(result)).toContain('/login');
    expect(router.serializeUrl(result)).toContain('returnUrl=%2Freports');
  });
  it('redirects when a refresh token exists but the access token is not expired', () => {
    auth.hasValidToken.and.returnValue(false);
    auth.hasRefreshToken.and.returnValue(true);
    auth.isTokenExpired.and.returnValue(false);

    const result = guard.canActivate({} as ActivatedRouteSnapshot, state) as UrlTree;

    expect(router.serializeUrl(result)).toContain('/login');
    expect(auth.refreshToken).not.toHaveBeenCalled();
  });

  it('supports the functional auth guard through the injected class guard', () => {
    auth.hasValidToken.and.returnValue(true);

    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, state)
    );

    expect(result).toBeTrue();
  });

});
