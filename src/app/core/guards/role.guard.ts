import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth.service';

@Injectable({
  providedIn: 'root'
})
export class RoleGuard implements CanActivate {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  canActivate(route: ActivatedRouteSnapshot): boolean | UrlTree {
    const expectedRoles = (route.data?.['roles'] as readonly string[] | undefined) ?? [];
    return this.authService.hasAnyRole(expectedRoles)
      ? true
      : this.router.createUrlTree(['/dashboard']);
  }
}

export const roleGuard = (allowedRoles: readonly string[]): CanActivateFn => {
  return () => {
    const authService = inject(AuthService);
    const router = inject(Router);
    return authService.hasAnyRole(allowedRoles)
      ? true
      : router.createUrlTree(['/dashboard']);
  };
};
