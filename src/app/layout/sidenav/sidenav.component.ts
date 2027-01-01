import { Component, EventEmitter, Output, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/services/auth.service';
import { FeatureFlagsService } from '../../core/services/feature-flags.service';
import { CONFIGURE_COMPANY_ROLES, MANAGE_COLLECTIONS_AND_REPORTS_ROLES } from '../../core/constants/roles';

@Component({
  selector: 'app-sidenav',
  imports: [RouterLink, RouterLinkActive, MatListModule, MatIconModule],
  templateUrl: './sidenav.component.html',
  styleUrl: './sidenav.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SidenavComponent {
  private readonly authService = inject(AuthService);
  readonly featureFlags = inject(FeatureFlagsService);

  get canManageCollectionsAndReports(): boolean {
    return this.authService.hasAnyRole(MANAGE_COLLECTIONS_AND_REPORTS_ROLES);
  }

  get canConfigureCompany(): boolean {
    return this.authService.hasAnyRole(CONFIGURE_COMPANY_ROLES);
  }

  @Output() navClick = new EventEmitter<void>();

  onNavClick(): void {
    this.navClick.emit();
  }
}
