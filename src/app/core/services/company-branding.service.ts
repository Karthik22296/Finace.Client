import { Injectable, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiConfiguration } from '../../../api/api-configuration';

export interface CompanyBranding {
  companyName: string;
  tagline: string;
  logoDataUrl: string | null;
  primaryColor: string;
  accentColor: string;
  goldColor: string;
  presetId: string;
  customerPrefix: string;
  loanPrefix: string;
  collectionPrefix: string;
}

export interface BrandThemePreset {
  id: string;
  name: string;
  description: string;
  primaryColor: string;
  accentColor: string;
  goldColor: string;
  sampleTagline: string;
}

export const BRAND_THEME_PRESETS: readonly BrandThemePreset[] = [
  {
    id: 'monochrome',
    name: 'Classic Monochrome',
    description: 'Minimal ink & slate fintech look',
    primaryColor: '#111111',
    accentColor: '#16a34a',
    goldColor: '#d97706',
    sampleTagline: 'Simple. Secure. Built for Daily Collections.'
  },
  {
    id: 'karpagam',
    name: 'Karpagam Navy & Green',
    description: 'Deep navy trust with leaf green growth',
    primaryColor: '#0b2545',
    accentColor: '#2e7d32',
    goldColor: '#c59b27',
    sampleTagline: 'Empowering Dreams. Enriching Lives.'
  },
  {
    id: 'emerald',
    name: 'Emerald Fintech',
    description: 'Fresh teal & emerald modern banking',
    primaryColor: '#065f46',
    accentColor: '#0d9488',
    goldColor: '#d97706',
    sampleTagline: 'Trusted Financial Partner for a Better Tomorrow.'
  },
  {
    id: 'indigo',
    name: 'Royal Indigo',
    description: 'Structured corporate blue palette',
    primaryColor: '#1e3a8a',
    accentColor: '#2563eb',
    goldColor: '#f59e0b',
    sampleTagline: 'Built for Speed, Clarity, and Growth.'
  }
];

export const DEFAULT_BRANDING: CompanyBranding = {
  companyName: '',
  tagline: '',
  logoDataUrl: null,
  primaryColor: '#111111',
  accentColor: '#16a34a',
  goldColor: '#d97706',
  presetId: 'monochrome',
  customerPrefix: 'CUST',
  loanPrefix: 'LN',
  collectionPrefix: 'COL'
};

const STORAGE_KEY = 'finance_company_branding_v1';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const PREFIX_RE = /^[A-Za-z0-9]{0,10}$/;

function sanitizeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

export function sanitizeCodePrefix(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().replace(/-+$/, '').toUpperCase();
  if (cleaned === '') return '';
  return PREFIX_RE.test(cleaned) ? cleaned : fallback;
}

export function isValidLogoUrl(value: string | null | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('//')) return false;
  const lower = trimmed.toLowerCase();
  return (
    lower.startsWith('data:image/') ||
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    trimmed.startsWith('/')
  );
}

@Injectable({ providedIn: 'root' })
export class CompanyBrandingService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly apiConfig = inject(ApiConfiguration, { optional: true });
  private readonly _branding = signal<CompanyBranding>(this.readFromStorage());
  readonly branding = this._branding.asReadonly();
  readonly presets = BRAND_THEME_PRESETS;

  constructor() {
    effect(() => {
      this.applyCssVariables(this._branding());
    });
  }

  loadFromServer(): void {
    if (!this.http || !this.apiConfig?.rootUrl) return;
    this.http
      .get<Partial<CompanyBranding> | null>(`${this.apiConfig.rootUrl}/api/config/branding`)
      .subscribe({
        next: remote => {
          if (!remote || typeof remote !== 'object') return;
          this.applyMerged(remote);
        },
        error: () => {
          // Keep cached localStorage branding silently when offline, unauthenticated, or 404.
        }
      });
  }

  saveBranding(next: Partial<CompanyBranding>): void {
    const updated = this.applyMerged(next);
    if (this.http && this.apiConfig?.rootUrl) {
      this.http
        .put<Partial<CompanyBranding>>(`${this.apiConfig.rootUrl}/api/config/branding`, updated)
        .subscribe({
          error: () => {
            // Local cache is already updated; backend sync retries on next save.
          }
        });
    }
  }

  private applyMerged(next: Partial<CompanyBranding>): CompanyBranding {
    const current = this._branding();
    const logoCandidate = next.logoDataUrl !== undefined ? next.logoDataUrl : current.logoDataUrl;
    const normalizedLogo =
      logoCandidate?.trim() && isValidLogoUrl(logoCandidate)
        ? logoCandidate.trim()
        : null;

    const updated: CompanyBranding = {
      companyName: (next.companyName ?? current.companyName).trim(),
      tagline: (next.tagline ?? current.tagline).trim(),
      logoDataUrl: normalizedLogo,
      primaryColor: sanitizeColor(next.primaryColor, current.primaryColor),
      accentColor: sanitizeColor(next.accentColor, current.accentColor),
      goldColor: sanitizeColor(next.goldColor, current.goldColor),
      presetId: next.presetId ?? current.presetId,
      customerPrefix: sanitizeCodePrefix(next.customerPrefix, current.customerPrefix),
      loanPrefix: sanitizeCodePrefix(next.loanPrefix, current.loanPrefix),
      collectionPrefix: sanitizeCodePrefix(next.collectionPrefix, current.collectionPrefix)
    };

    this._branding.set(updated);
    this.writeToStorage(updated);
    return updated;
  }

  formatCustomerCode(id?: number | null): string {
    const prefix = this._branding().customerPrefix;
    const padded = id ? String(id).padStart(3, '0') : '000';
    return prefix ? `${prefix}-${padded}` : padded;
  }

  formatLoanNumber(idOrSuffix: number | string): string {
    const prefix = this._branding().loanPrefix;
    return prefix ? `${prefix}-${idOrSuffix}` : String(idOrSuffix);
  }

  formatCollectionCode(suffix: number | string): string {
    const prefix = this._branding().collectionPrefix;
    return prefix ? `${prefix}-${suffix}` : String(suffix);
  }

  applyPreset(presetId: string): void {
    const preset = BRAND_THEME_PRESETS.find(item => item.id === presetId);
    if (!preset) return;
    const current = this._branding();
    this.saveBranding({
      presetId: preset.id,
      primaryColor: preset.primaryColor,
      accentColor: preset.accentColor,
      goldColor: preset.goldColor,
      tagline: current.tagline || preset.sampleTagline
    });
  }

  resetBranding(): void {
    this._branding.set({ ...DEFAULT_BRANDING });
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access failures in restricted environments.
    }
  }

  private applyCssVariables(branding: CompanyBranding): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement.style;
    root.setProperty('--color-primary', branding.primaryColor);
    root.setProperty('--color-primary-hover', `color-mix(in srgb, ${branding.primaryColor} 84%, black)`);
    root.setProperty('--color-primary-light', `color-mix(in srgb, ${branding.primaryColor} 10%, white)`);
    root.setProperty('--color-brand-accent', branding.accentColor);
    root.setProperty('--color-brand-gold', branding.goldColor);
  }

  private readFromStorage(): CompanyBranding {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_BRANDING };
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_BRANDING };
      const record = parsed as Record<string, unknown>;
      const logoRaw = typeof record['logoDataUrl'] === 'string' ? record['logoDataUrl'] : null;
      return {
        companyName: typeof record['companyName'] === 'string' ? record['companyName'] : '',
        tagline: typeof record['tagline'] === 'string' ? record['tagline'] : '',
        logoDataUrl: logoRaw && isValidLogoUrl(logoRaw) ? logoRaw : null,
        primaryColor: sanitizeColor(record['primaryColor'], DEFAULT_BRANDING.primaryColor),
        accentColor: sanitizeColor(record['accentColor'], DEFAULT_BRANDING.accentColor),
        goldColor: sanitizeColor(record['goldColor'], DEFAULT_BRANDING.goldColor),
        presetId: typeof record['presetId'] === 'string' ? record['presetId'] : DEFAULT_BRANDING.presetId,
        customerPrefix: sanitizeCodePrefix(record['customerPrefix'], DEFAULT_BRANDING.customerPrefix),
        loanPrefix: sanitizeCodePrefix(record['loanPrefix'], DEFAULT_BRANDING.loanPrefix),
        collectionPrefix: sanitizeCodePrefix(record['collectionPrefix'], DEFAULT_BRANDING.collectionPrefix)
      };
    } catch {
      return { ...DEFAULT_BRANDING };
    }
  }

  private writeToStorage(branding: CompanyBranding): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(branding));
    } catch {
      // Ignore storage quota / privacy mode failures cleanly.
    }
  }
}
