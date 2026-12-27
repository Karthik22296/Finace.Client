import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth.service';

function hasRequiredRole(authService: AuthService, expectedRoles: string[]): boolean {
  if (!expectedRoles.length) {
    return true;
  }

  const currentRole = authService.getRole();
  const currentUser = authService.currentUser();
  let userRoles: string[];
  if (currentUser?.roles?.length) {
    userRoles = currentUser.roles;
  } else if (currentRole) {
    userRoles = [currentRole];
  } else {
    userRoles = [];
  }

  return expectedRoles.some(expected =>
    userRoles.some(r => r.toLowerCase() === expected.toLowerCase())
  );
}

@Injectable({
  providedIn: 'root'
})
export class RoleGuard implements CanActivate {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  canActivate(route: ActivatedRouteSnapshot): boolean | UrlTree {
    const expectedRoles = (route.data?.['roles'] as string[]) || [];
    return hasRequiredRole(this.authService, expectedRoles)
      ? true
      : this.router.createUrlTree(['/dashboard']);
  }
}

export const roleGuard = (allowedRoles: string[]): CanActivateFn => {
  return () => {
    const authService = inject(AuthService);
    const router = inject(Router);
    return hasRequiredRole(authService, allowedRoles)
      ? true
      : router.createUrlTree(['/dashboard']);
  };
};
