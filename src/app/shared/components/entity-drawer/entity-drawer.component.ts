import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { CustomerDetailComponent } from '../../../pages/customers/customer-detail/customer-detail.component';
import { LoanDetailComponent } from '../../../pages/loans/loan-detail/loan-detail.component';

@Component({
  selector: 'app-entity-drawer',
  standalone: true,
  imports: [
    MatButtonModule,
    MatIconModule,
    CustomerDetailComponent,
    LoanDetailComponent
  ],
  templateUrl: './entity-drawer.component.html',
  styleUrl: './entity-drawer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EntityDrawerComponent {
  readonly drawer = inject(EntityDrawerService);
  private readonly router = inject(Router);

  openFullPage(): void {
    const url = this.drawer.fullPageUrl();
    if (!url) return;
    this.drawer.close();
    void this.router.navigateByUrl(url);
  }
}
