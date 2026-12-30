import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { RoleGuard, roleGuard } from './role.guard';

describe('RoleGuard', () => {
  let guard: RoleGuard;
  let router: Router;
  let auth: {
    getRole: jasmine.Spy;
    currentUser: jasmine.Spy;
    hasAnyRole: jasmine.Spy;
  };

  beforeEach(() => {
    auth = {
      getRole: jasmine.createSpy('getRole').and.returnValue(null),
      currentUser: jasmine.createSpy('currentUser').and.returnValue(null),
      hasAnyRole: jasmine.createSpy('hasAnyRole').and.callFake((allowedRoles: readonly string[]) => {
        if (!allowedRoles.length) return true;
        const allowed = new Set(allowedRoles.map(r => r.toLowerCase()));
        const user = auth.currentUser() as { roles?: string[]; role?: string } | null;
        const candidates = (user?.roles ?? []).filter(Boolean).map(r => r.toLowerCase());
        if (user?.role) candidates.push(user.role.toLowerCase());
        const fallback = auth.getRole() as string | null;
        if (fallback && candidates.length === 0) candidates.push(fallback.toLowerCase());
        return candidates.some(r => allowed.has(r));
      })
    };
    TestBed.configureTestingModule({
      providers: [RoleGuard, provideRouter([]), { provide: AuthService, useValue: auth }]
    });
    guard = TestBed.inject(RoleGuard);
    router = TestBed.inject(Router);
  });

  it('allows routes without a role restriction', () => {
    expect(guard.canActivate({ data: {} } as unknown as ActivatedRouteSnapshot)).toBeTrue();
    expect(auth.getRole).not.toHaveBeenCalled();
  });

  it('allows a user whose role matches case-insensitively', () => {
    auth.currentUser.and.returnValue({ roles: ['mAnAgEr'] });
    expect(guard.canActivate({ data: { roles: ['Manager'] } } as unknown as ActivatedRouteSnapshot)).toBeTrue();
  });

  it('falls back to the primary role when the role array is empty', () => {
    auth.currentUser.and.returnValue({ roles: [] });
    auth.getRole.and.returnValue('Admin');
    expect(guard.canActivate({ data: { roles: ['admin'] } } as unknown as ActivatedRouteSnapshot)).toBeTrue();
  });

  it('redirects users without an allowed role to the dashboard', () => {
    auth.currentUser.and.returnValue({ roles: ['Collector'] });
    const result = guard.canActivate({ data: { roles: ['Admin', 'Manager'] } } as unknown as ActivatedRouteSnapshot);
    expect(result instanceof UrlTree).toBeTrue();
    expect(router.serializeUrl(result as UrlTree)).toBe('/dashboard');
  });

  it('redirects when neither user roles nor a primary role is available', () => {
    auth.currentUser.and.returnValue(null);
    auth.getRole.and.returnValue(null);

    const result = guard.canActivate({ data: { roles: ['Admin'] } } as unknown as ActivatedRouteSnapshot);

    expect(result instanceof UrlTree).toBeTrue();
    expect(router.serializeUrl(result as UrlTree)).toBe('/dashboard');
  });

  it('allows the functional guard to use the primary role when user roles are empty', () => {
    auth.currentUser.and.returnValue({ roles: [] });
    auth.getRole.and.returnValue('mAnAgEr');

    const result = TestBed.runInInjectionContext(() =>
      roleGuard(['Admin', 'Manager'])({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)
    );

    expect(result).toBeTrue();
  });

  it('redirects through the functional guard when the user has no allowed role', () => {
    auth.currentUser.and.returnValue({ roles: ['Collector'] });
    auth.getRole.and.returnValue('Collector');

    const result = TestBed.runInInjectionContext(() =>
      roleGuard(['Admin'])({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)
    );

    expect(result instanceof UrlTree).toBeTrue();
    expect(router.serializeUrl(result as UrlTree)).toBe('/dashboard');
  });
});
