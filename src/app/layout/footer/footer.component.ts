import { Component, ChangeDetectionStrategy, computed, inject } from '@angular/core';
import { CompanyConfigService } from '../../core/services/company-config.service';

@Component({
  selector: 'app-footer',
  imports: [],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FooterComponent {
  private readonly companyConfig = inject(CompanyConfigService);

  readonly currentYear = new Date().getFullYear();
  readonly companyName = computed(() => this.companyConfig.settings()?.companyName?.trim() || 'Daily Finance');
}
