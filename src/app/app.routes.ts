import { Routes } from '@angular/router';
import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { AuthGuard } from './core/guards/auth.guard';
import { RoleGuard } from './core/guards/role.guard';
import { CONFIGURE_COMPANY_ROLES, MANAGE_COLLECTIONS_AND_REPORTS_ROLES } from './core/constants/roles';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent)
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [AuthGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', loadComponent: () => import('./pages/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'customers', loadComponent: () => import('./pages/customers/customers-list/customers-list.component').then(m => m.CustomersListComponent) },
      { path: 'customers/new', loadComponent: () => import('./pages/customers/customer-create/customer-create.component').then(m => m.CustomerCreateComponent) },
      { path: 'customers/:id', loadComponent: () => import('./pages/customers/customer-detail/customer-detail.component').then(m => m.CustomerDetailComponent) },
      { path: 'loans/:id', loadComponent: () => import('./pages/loans/loan-detail/loan-detail.component').then(m => m.LoanDetailComponent) },
      { path: 'loans', loadComponent: () => import('./pages/loans/loans-list/loans-list.component').then(m => m.LoansListComponent) },
      { path: 'collections/route', loadComponent: () => import('./pages/collections/collection-route/collection-route.component').then(m => m.CollectionRouteComponent) },
      { path: 'collections/handovers', loadComponent: () => import('./pages/collections/cash-handovers/cash-handovers.component').then(m => m.CashHandoversComponent) },
      {
        path: 'routes',
        loadComponent: () => import('./pages/routes/routes-management.component').then(m => m.RoutesManagementComponent),
        canActivate: [RoleGuard],
        data: { roles: MANAGE_COLLECTIONS_AND_REPORTS_ROLES }
      },
      { 
        path: 'collections/verify', 
        loadComponent: () => import('./pages/collections/collection-verify/collection-verify.component').then(m => m.CollectionVerifyComponent),
        canActivate: [RoleGuard],
        data: { roles: MANAGE_COLLECTIONS_AND_REPORTS_ROLES }
      },
      { 
        path: 'reports', 
        loadComponent: () => import('./pages/reports/reports.component').then(m => m.ReportsComponent),
        canActivate: [RoleGuard],
        data: { roles: MANAGE_COLLECTIONS_AND_REPORTS_ROLES }
      },
      {
        path: 'audit-logs',
        loadComponent: () => import('./pages/audit-logs/audit-logs.component').then(m => m.AuditLogsComponent),
        canActivate: [RoleGuard],
        data: { roles: MANAGE_COLLECTIONS_AND_REPORTS_ROLES }
      },
      {
        path: 'settings/setup',
        loadComponent: () => import('./pages/settings/setup.component').then(m => m.SetupComponent),
        canActivate: [RoleGuard],
        data: { roles: CONFIGURE_COMPANY_ROLES }
      },
    ]
  },
  { path: '**', redirectTo: '' }
];
