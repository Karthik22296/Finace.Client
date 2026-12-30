import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationHistoryService } from '../../core/services/navigation-history.service';

interface BreadcrumbItem {
  label: string;
  link?: string;
}

@Component({
  selector: 'app-page-breadcrumb',
  standalone: true,
  imports: [RouterLink, MatIconModule],
  templateUrl: './page-breadcrumb.component.html',
  styleUrls: ['./page-breadcrumb.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PageBreadcrumbComponent {
  readonly currentLabel = input<string | null>(null);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly navHistory = inject(NavigationHistoryService);
  private readonly currentUrl = signal(this.router.url);

  readonly items = computed(() => {
    const crumbs = this.resolveCrumbs(this.currentUrl());
    const override = this.currentLabel()?.trim();
    if (!override || crumbs.length === 0) return crumbs;
    return crumbs.map((crumb, index) => index === crumbs.length - 1 ? { ...crumb, label: override } : crumb);
  });

  readonly isDashboard = computed(() => {
    const path = this.currentUrl().split('?')[0].split('#')[0].split('/').filter(Boolean).join('/');
    return path === '' || path === 'dashboard';
  });

  readonly fallbackBackUrl = computed(() => {
    const crumbs = this.items();
    for (let i = crumbs.length - 2; i >= 0; i--) {
      const link = crumbs[i].link;
      if (link) return link;
    }
    return '/dashboard';
  });

  readonly showBackButton = computed(() => {
    if (this.isDashboard()) return false;
    const hasParentCrumb = this.items().length > 1;
    return hasParentCrumb || this.navHistory.canGoBack();
  });

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef))
      .subscribe(event => this.currentUrl.set(event.urlAfterRedirects));
  }

  onBack(): void {
    this.navHistory.goBack(this.fallbackBackUrl());
  }

  private resolveCrumbs(url: string): BreadcrumbItem[] {
    const path = url.split('?')[0].split('#')[0].split('/').filter(Boolean).join('/');
    if (path === 'dashboard' || path === '') return [{ label: 'Dashboard' }];
    if (path === 'customers') return [{ label: 'Customers' }];
    if (path === 'customers/new') return [{ label: 'Customers', link: '/customers' }, { label: 'New Customer' }];
    if (path.startsWith('customers/')) return [{ label: 'Customers', link: '/customers' }, { label: 'Customer Details' }];
    if (path === 'loans') return [{ label: 'Loans' }];
    if (path.startsWith('loans/')) return [{ label: 'Loans', link: '/loans' }, { label: 'Loan Details' }];
    if (path === 'collections/route') return [{ label: 'Collections' }, { label: 'Daily Route' }];
    if (path === 'collections/verify') return [{ label: 'Collections', link: '/collections/route' }, { label: 'Verification' }];
    if (path === 'reports') return [{ label: 'Reports' }];
    if (path === 'settings/setup') return [{ label: 'Dashboard', link: '/dashboard' }, { label: 'Company Setup' }];

    const segments = path.split('/').filter(Boolean);
    return segments.map((segment, index) => ({
      label: segment.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' '),
      ...(index < segments.length - 1 ? { link: '/' + segments.slice(0, index + 1).join('/') } : {})
    }));
  }
}
