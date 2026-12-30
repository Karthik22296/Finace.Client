import { ApplicationConfig, ErrorHandler, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideNativeDateAdapter } from '@angular/material/core';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { correlationIdInterceptor } from './core/interceptors/correlation-id.interceptor';
import { loaderInterceptor } from './core/interceptors/loader.interceptor';
import { AppErrorHandler } from './core/services/app-error-handler.service';
import { provideApiConfiguration } from '../api/api-configuration';
import { environment } from '../environments/environment';

import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideAnimationsAsync(),
    provideNativeDateAdapter(),
    provideHttpClient(withInterceptors([correlationIdInterceptor, authInterceptor, loaderInterceptor])),
    { provide: ErrorHandler, useClass: AppErrorHandler },
    provideApiConfiguration(environment.apiUrl)
  ]
};
