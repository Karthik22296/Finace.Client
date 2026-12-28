import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { AuthGuard } from './core/guards/auth.guard';
import { RoleGuard } from './core/guards/role.guard';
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

  it('protects collection verification and reports with administrative roles', () => {
    const children = routes.find(route => route.path === '')?.children ?? [];
    const verification = children.find(route => route.path === 'collections/verify');
    const reports = children.find(route => route.path === 'reports');
    const registration = children.find(route => route.path === 'users/register');

    expect(verification?.canActivate).toContain(RoleGuard);
    expect(verification?.data?.['roles']).toEqual(['Admin', 'Manager']);
    expect(reports?.canActivate).toContain(RoleGuard);
    expect(reports?.data?.['roles']).toEqual(['Admin', 'Manager']);
    expect(registration?.canActivate).toContain(RoleGuard);
    expect(registration?.data?.['roles']).toEqual(['Admin', 'Manager']);
  });

  it('provides lazy component loaders for each configured application page', async () => {
    const children = routes.find(route => route.path === '')?.children ?? [];
    const lazyRoutes = [
      ...routes.filter(route => typeof route.loadComponent === 'function'),
      ...children.filter(route => typeof route.loadComponent === 'function')
    ];

    expect(lazyRoutes.length).toBe(11);
    const loaded = await Promise.all(lazyRoutes.map(route => route.loadComponent!()));
    expect(loaded.length).toBe(11);
    loaded.forEach(component => expect(component).toBeTruthy());
  });
});
