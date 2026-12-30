import { Pipe, PipeTransform, inject } from '@angular/core';
import { CompanyBrandingService } from '../../core/services/company-branding.service';

@Pipe({
  name: 'customerCode',
  standalone: true,
  pure: true
})
export class CustomerCodePipe implements PipeTransform {
  private readonly branding = inject(CompanyBrandingService);

  transform(id?: number | null): string {
    return this.branding.formatCustomerCode(id);
  }
}
