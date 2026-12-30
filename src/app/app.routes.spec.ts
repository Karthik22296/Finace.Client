import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { AuthGuard } from './core/guards/auth.guard';
import { RoleGuard } from './core/guards/role.guard';
import { CONFIGURE_COMPANY_ROLES, MANAGE_COLLECTIONS_AND_REPORTS_ROLES } from './core/constants/roles';
import { routes } from './app.routes';

describe('application routes', () => {
  it('keeps login public and protects the application layout with authentication', () => {
    const login = routes.find(route => route.path === 'login');
    const layout = routes.find(route => route.path === '');

    expect(login?.canActivate).toBeUndefined();
    expect(typeof login?.loadComponent).toBe('function');
    expect(layout?.component).toBe(MainLayoutComponent);
    expect(layout?.canActivate).toContain(AuthGuard);
  });

  it('protects collection verification, reports, audit logs, and setup with authorized roles', () => {
    const children = routes.find(route => route.path === '')?.children ?? [];
    const verification = children.find(route => route.path === 'collections/verify');
    const reports = children.find(route => route.path === 'reports');
    const auditLogs = children.find(route => route.path === 'audit-logs');
    const setup = children.find(route => route.path === 'settings/setup');

    expect(verification?.canActivate).toContain(RoleGuard);
    expect(verification?.data?.['roles']).toEqual(MANAGE_COLLECTIONS_AND_REPORTS_ROLES);
    expect(reports?.canActivate).toContain(RoleGuard);
    expect(reports?.data?.['roles']).toEqual(MANAGE_COLLECTIONS_AND_REPORTS_ROLES);
    expect(auditLogs?.canActivate).toContain(RoleGuard);
    expect(auditLogs?.data?.['roles']).toEqual(MANAGE_COLLECTIONS_AND_REPORTS_ROLES);
    expect(setup?.canActivate).toContain(RoleGuard);
    expect(setup?.data?.['roles']).toEqual(CONFIGURE_COMPANY_ROLES);
  });

  it('provides lazy component loaders for each configured application page', async () => {
    const children = routes.find(route => route.path === '')?.children ?? [];
    const lazyRoutes = [
      ...routes.filter(route => typeof route.loadComponent === 'function'),
      ...children.filter(route => typeof route.loadComponent === 'function')
    ];

    expect(lazyRoutes.length).toBe(12);
    const loaded = await Promise.all(lazyRoutes.map(route => route.loadComponent!()));
    expect(loaded.length).toBe(12);
    loaded.forEach(component => expect(component).toBeTruthy());
  });
});
