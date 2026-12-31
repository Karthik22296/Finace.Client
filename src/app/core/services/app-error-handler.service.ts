import { ErrorHandler, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface ClientErrorEvent {
  timestampUtc: string;
  route: string;
  message: string;
}

export interface ParsedSentryDsn {
  envelopeUrl: string;
  publicKey: string;
}

export function parseSentryDsn(dsn: string): ParsedSentryDsn | null {
  const trimmed = dsn.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    const projectId = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (!parsed.username || !projectId || !parsed.host) {
      return null;
    }
    return {
      publicKey: parsed.username,
      envelopeUrl: `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`
    };
  } catch {
    return null;
  }
}

function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replaceAll('-', '');
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  }
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

@Injectable({ providedIn: 'root' })
export class AppErrorHandler implements ErrorHandler {
  private readonly recentErrors: ClientErrorEvent[] = [];
  private sentryDsnOverride?: string;

  /** Overrides the configured Sentry DSN (intended for tests or runtime config). */
  setSentryDsn(dsn: string): void {
    this.sentryDsnOverride = dsn;
  }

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
    this.sendToSentry(entry, error instanceof Error ? error.stack : undefined);
  }

  private sendToSentry(entry: ClientErrorEvent, stack?: string): void {
    const dsn = this.sentryDsnOverride ?? environment.sentryDsn;
    const target = parseSentryDsn(dsn);
    if (!target || typeof fetch !== 'function') {
      return;
    }

    const eventId = generateEventId();
    const header = JSON.stringify({
      event_id: eventId,
      sent_at: entry.timestampUtc,
      dsn
    });
    const itemHeader = JSON.stringify({ type: 'event' });
    const payload = JSON.stringify({
      event_id: eventId,
      timestamp: entry.timestampUtc,
      platform: 'javascript',
      level: 'error',
      environment: environment.production ? 'production' : 'development',
      message: entry.message,
      request: { url: entry.route },
      extra: stack ? { stack } : undefined
    });

    const body = `${header}\n${itemHeader}\n${payload}\n`;
    const url = `${target.envelopeUrl}?sentry_key=${encodeURIComponent(target.publicKey)}&sentry_version=7`;

    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-sentry-envelope' },
      body,
      keepalive: true
    }).catch(() => undefined);
  }
}
