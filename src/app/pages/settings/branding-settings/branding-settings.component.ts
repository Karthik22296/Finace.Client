import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import {
  BRAND_THEME_PRESETS,
  BrandThemePreset,
  CompanyBrandingService,
  isValidLogoUrl
} from '../../../core/services/company-branding.service';
import { CompanyConfigService } from '../../../core/services/company-config.service';
import { ToastService } from '../../../core/services/toast.service';

const MAX_LOGO_BYTES = 1.5 * 1024 * 1024;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

@Component({
  selector: 'app-branding-settings',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule
  ],
  templateUrl: './branding-settings.component.html',
  styleUrl: './branding-settings.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BrandingSettingsComponent {
  private readonly fb = inject(FormBuilder);
  private readonly brandingService = inject(CompanyBrandingService);
  private readonly companyConfig = inject(CompanyConfigService);
  private readonly toast = inject(ToastService);

  readonly presets = BRAND_THEME_PRESETS;
  readonly selectedPresetId = signal(this.brandingService.branding().presetId);
  readonly previewLogo = signal<string | null>(this.brandingService.branding().logoDataUrl);
  readonly uploadError = signal('');

  readonly form = this.fb.nonNullable.group({
    companyName: [this.brandingService.branding().companyName, [Validators.maxLength(150)]],
    tagline: [this.brandingService.branding().tagline, [Validators.maxLength(160)]],
    logoUrl: [
      (() => {
        const logo = this.brandingService.branding().logoDataUrl;
        return logo && !logo.startsWith('data:') ? logo : '';
      })()
    ],
    primaryColor: [
      this.brandingService.branding().primaryColor,
      [Validators.required, Validators.pattern(HEX_COLOR_RE)]
    ],
    accentColor: [
      this.brandingService.branding().accentColor,
      [Validators.required, Validators.pattern(HEX_COLOR_RE)]
    ],
    goldColor: [
      this.brandingService.branding().goldColor,
      [Validators.required, Validators.pattern(HEX_COLOR_RE)]
    ],
    customerPrefix: [
      this.brandingService.branding().customerPrefix,
      [Validators.required, Validators.pattern(/^[A-Za-z0-9]{1,10}$/)]
    ],
    loanPrefix: [
      this.brandingService.branding().loanPrefix,
      [Validators.required, Validators.pattern(/^[A-Za-z0-9]{1,10}$/)]
    ],
    collectionPrefix: [
      this.brandingService.branding().collectionPrefix,
      [Validators.required, Validators.pattern(/^[A-Za-z0-9]{1,10}$/)]
    ]
  });

  private readonly companyNameValue = toSignal(this.form.controls.companyName.valueChanges, {
    initialValue: this.form.controls.companyName.value
  });
  private readonly taglineValue = toSignal(this.form.controls.tagline.valueChanges, {
    initialValue: this.form.controls.tagline.value
  });
  readonly previewPrimary = toSignal(this.form.controls.primaryColor.valueChanges, {
    initialValue: this.form.controls.primaryColor.value
  });
  readonly previewAccent = toSignal(this.form.controls.accentColor.valueChanges, {
    initialValue: this.form.controls.accentColor.value
  });
  readonly previewGold = toSignal(this.form.controls.goldColor.valueChanges, {
    initialValue: this.form.controls.goldColor.value
  });

  readonly previewTagline = computed(() => this.taglineValue().trim());
  readonly previewCompanyName = computed(() => {
    const draft = this.companyNameValue().trim();
    return draft || this.companyConfig.settings()?.companyName?.trim() || 'Daily Finance';
  });

  onPresetClick(preset: BrandThemePreset): void {
    this.selectedPresetId.set(preset.id);
    this.form.patchValue({
      primaryColor: preset.primaryColor,
      accentColor: preset.accentColor,
      goldColor: preset.goldColor
    });
    if (!this.form.controls.tagline.value.trim()) {
      this.form.patchValue({ tagline: preset.sampleTagline });
    }
  }

  onColorInput(controlName: 'primaryColor' | 'accentColor' | 'goldColor', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.selectedPresetId.set('custom');
    this.form.controls[controlName].setValue(value);
  }

  onLogoUrlBlur(): void {
    const url = this.form.controls.logoUrl.value.trim();
    if (!url) return;
    if (!isValidLogoUrl(url)) {
      this.uploadError.set('Logo URL must start with https://, http://, /, or be a valid uploaded image.');
      return;
    }
    this.uploadError.set('');
    this.previewLogo.set(url);
  }

  onLogoFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.uploadError.set('Please select an image file (PNG, JPG, WebP, or SVG).');
      input.value = '';
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      this.uploadError.set('Logo file must be 1.5 MB or smaller.');
      input.value = '';
      return;
    }

    this.uploadError.set('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        this.previewLogo.set(reader.result);
        this.form.controls.logoUrl.setValue('');
      }
    };
    reader.onerror = () => {
      this.uploadError.set('Unable to read the selected image file.');
    };
    reader.readAsDataURL(file);
    input.value = '';
  }

  removeLogo(): void {
    this.previewLogo.set(null);
    this.form.controls.logoUrl.setValue('');
    this.uploadError.set('');
  }

  saveBranding(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('Please enter valid 6-digit hex colors (e.g. #0b2545).');
      return;
    }

    const raw = this.form.getRawValue();
    const logoCandidate = raw.logoUrl.trim() || this.previewLogo();
    if (logoCandidate && !isValidLogoUrl(logoCandidate)) {
      this.uploadError.set('Invalid logo URL.');
      return;
    }

    this.brandingService.saveBranding({
      companyName: raw.companyName,
      tagline: raw.tagline,
      logoDataUrl: logoCandidate || null,
      primaryColor: raw.primaryColor,
      accentColor: raw.accentColor,
      goldColor: raw.goldColor,
      presetId: this.selectedPresetId(),
      customerPrefix: raw.customerPrefix,
      loanPrefix: raw.loanPrefix,
      collectionPrefix: raw.collectionPrefix
    });
    this.toast.success('Company branding & theme applied.');
  }

  resetBranding(): void {
    this.brandingService.resetBranding();
    const defaults = this.brandingService.branding();
    this.selectedPresetId.set(defaults.presetId);
    this.previewLogo.set(defaults.logoDataUrl);
    this.uploadError.set('');
    this.form.reset({
      companyName: defaults.companyName,
      tagline: defaults.tagline,
      logoUrl: '',
      primaryColor: defaults.primaryColor,
      accentColor: defaults.accentColor,
      goldColor: defaults.goldColor,
      customerPrefix: defaults.customerPrefix,
      loanPrefix: defaults.loanPrefix,
      collectionPrefix: defaults.collectionPrefix
    });
    this.toast.success('Branding reset to default monochrome theme.');
  }
}
