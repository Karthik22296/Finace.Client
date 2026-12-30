import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { LoaderService } from '../services/loader.service';

const SILENT_URL_PATTERNS = [
  '/api/search',
  '/api/notifications',
  '/api/config/active',
  '/api/reminders',
];

export const loaderInterceptor: HttpInterceptorFn = (req, next) => {
  const skipLoader =
    req.headers.has('X-Skip-Loader') ||
    SILENT_URL_PATTERNS.some(pattern => req.url.toLowerCase().includes(pattern));

  if (skipLoader) {
    const cleanReq = req.headers.has('X-Skip-Loader')
      ? req.clone({ headers: req.headers.delete('X-Skip-Loader') })
      : req;
    return next(cleanReq);
  }

  const loaderService = inject(LoaderService);
  loaderService.show();

  return next(req).pipe(
    finalize(() => loaderService.hide())
  );
};
