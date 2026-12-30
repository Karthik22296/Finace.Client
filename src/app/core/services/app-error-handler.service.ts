import { ErrorHandler, Injectable } from '@angular/core';

export interface ClientErrorEvent {
  timestampUtc: string;
  route: string;
  message: string;
}

@Injectable({ providedIn: 'root' })
export class AppErrorHandler implements ErrorHandler {
  private readonly recentErrors: ClientErrorEvent[] = [];

  getRecentErrors(): readonly ClientErrorEvent[] {
    return this.recentErrors;
  }

  handleError(error: unknown): void {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'Unexpected application error';

    const route = typeof window !== 'undefined' ? window.location.pathname : '';
    const entry: ClientErrorEvent = {
      timestampUtc: new Date().toISOString(),
      route,
      message
    };

    this.recentErrors.unshift(entry);
    if (this.recentErrors.length > 25) {
      this.recentErrors.pop();
    }

    console.error('[AppError]', entry, error);
  }
}
