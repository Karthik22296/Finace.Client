import { Component, EventEmitter, Output, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-sidenav',
  imports: [RouterLink, RouterLinkActive, MatListModule, MatIconModule],
  templateUrl: './sidenav.component.html',
  styleUrl: './sidenav.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SidenavComponent {
  private readonly authService = inject(AuthService);

  get canManageCollectionsAndReports(): boolean {
    const roles = this.authService.currentUser()?.roles ?? [];
    const currentRole = this.authService.getRole();
    return [...roles, ...(currentRole ? [currentRole] : [])]
      .some(role => ['SuperAdmin', 'Owner', 'Admin', 'Manager', 'Accountant'].includes(role));
  }

  get canConfigureCompany(): boolean {
    const roles = this.authService.currentUser()?.roles ?? [];
    const currentRole = this.authService.getRole();
    return [...roles, ...(currentRole ? [currentRole] : [])]
      .some(role => ['SuperAdmin', 'Owner', 'Admin'].includes(role));
  }

  @Output() navClick = new EventEmitter<void>();

  onNavClick() {
    this.navClick.emit();
  }
}
