import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, UrlTree, provideRouter } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { RoleGuard } from './role.guard';

describe('RoleGuard', () => {
  let guard: RoleGuard;
  let router: Router;
  let auth: { getRole: jasmine.Spy; currentUser: jasmine.Spy };

  beforeEach(() => {
    auth = {
      getRole: jasmine.createSpy('getRole').and.returnValue(null),
      currentUser: jasmine.createSpy('currentUser').and.returnValue(null)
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
});
