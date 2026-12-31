import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { ApiConfiguration } from '../../../api/api-configuration';

export interface ServiceFlagsDto {
  enableReceipts: boolean;
  enableSmsNotifications: boolean;
  enableWhatsAppNotifications: boolean;
  enableEmailPasswordReset: boolean;
  enableRouteCover: boolean;
  enableEodHandover: boolean;
  enableOfflineMode: boolean;
  updatedBy?: string;
  updatedAtUtc?: string;
}

export type UpdateServiceFlagsRequest = Omit<ServiceFlagsDto, 'updatedBy' | 'updatedAtUtc'>;

export const DEFAULT_SERVICE_FLAGS: ServiceFlagsDto = {
  enableReceipts: true,
  enableSmsNotifications: false,
  enableWhatsAppNotifications: false,
  enableEmailPasswordReset: false,
  enableRouteCover: true,
  enableEodHandover: true,
  enableOfflineMode: false
};

@Injectable({
  providedIn: 'root'
})
export class FeatureFlagsService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);

  readonly flags = signal<ServiceFlagsDto>({ ...DEFAULT_SERVICE_FLAGS });
  readonly loaded = signal(false);

  readonly enableReceipts = computed(() => this.flags().enableReceipts);
  readonly enableSmsNotifications = computed(() => this.flags().enableSmsNotifications);
  readonly enableWhatsAppNotifications = computed(() => this.flags().enableWhatsAppNotifications);
  readonly enableEmailPasswordReset = computed(() => this.flags().enableEmailPasswordReset);
  readonly enableRouteCover = computed(() => this.flags().enableRouteCover);
  readonly enableEodHandover = computed(() => this.flags().enableEodHandover);
  readonly enableOfflineMode = computed(() => this.flags().enableOfflineMode);

  private get url(): string {
    return `${this.config.rootUrl}/api/config/services`;
  }

  loadFlags(): Observable<ServiceFlagsDto> {
    return this.http.get<ServiceFlagsDto>(this.url).pipe(
      tap(data => {
        this.flags.set({ ...DEFAULT_SERVICE_FLAGS, ...data });
        this.loaded.set(true);
      }),
      catchError(() => {
        // Safe rollout fallback if /api/config/services is not yet deployed (404) or unreachable
        this.flags.set({ ...DEFAULT_SERVICE_FLAGS });
        this.loaded.set(true);
        return of(this.flags());
      })
    );
  }

  updateFlags(request: UpdateServiceFlagsRequest): Observable<ServiceFlagsDto> {
    return this.http.put<ServiceFlagsDto>(this.url, request).pipe(
      tap(updated => {
        this.flags.set({ ...DEFAULT_SERVICE_FLAGS, ...updated });
        this.loaded.set(true);
      })
    );
  }
}
