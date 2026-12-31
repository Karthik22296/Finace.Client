import { AppErrorHandler, parseSentryDsn } from './app-error-handler.service';

describe('AppErrorHandler', () => {
  it('records structured client errors and caps buffer at 25 entries', () => {
    const consoleSpy = spyOn(console, 'error');
    const handler = new AppErrorHandler();

    handler.handleError(new Error('Boom 1'));
    handler.handleError('String failure');
    handler.handleError({ code: 500 });

    const errors = handler.getRecentErrors();
    expect(errors.length).toBe(3);
    expect(errors[0].message).toBe('Unexpected application error');
    expect(errors[1].message).toBe('String failure');
    expect(errors[2].message).toBe('Boom 1');
    expect(consoleSpy).toHaveBeenCalledTimes(3);

    for (let i = 0; i < 30; i++) {
      handler.handleError(new Error(`Err ${i}`));
    }
    expect(handler.getRecentErrors().length).toBe(25);
  });

  it('parses valid Sentry DSNs and rejects invalid ones', () => {
    expect(parseSentryDsn('')).toBeNull();
    expect(parseSentryDsn('not-a-url')).toBeNull();
    expect(parseSentryDsn('https://example.com/123')).toBeNull();

    expect(parseSentryDsn('https://abc123@o456.ingest.sentry.io/789')).toEqual({
      publicKey: 'abc123',
      envelopeUrl: 'https://o456.ingest.sentry.io/api/789/envelope/'
    });
  });

  it('does not call fetch when Sentry DSN is empty', () => {
    spyOn(console, 'error');
    const fetchSpy = spyOn(window, 'fetch');
    const handler = new AppErrorHandler();
    handler.setSentryDsn('');

    handler.handleError(new Error('Local only'));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('posts a Sentry envelope when a valid DSN is configured and swallows network failures', async () => {
    spyOn(console, 'error');
    const fetchSpy = spyOn(window, 'fetch').and.returnValue(Promise.reject(new Error('offline')));
    const handler = new AppErrorHandler();
    handler.setSentryDsn('https://pubKey@o123.ingest.sentry.io/456');

    handler.handleError(new Error('Remote boom'));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.calls.mostRecent().args;
    expect(String(url)).toContain('https://o123.ingest.sentry.io/api/456/envelope/?sentry_key=pubKey');
    expect(init?.method).toBe('POST');
    expect(init?.keepalive).toBeTrue();
    expect(String(init?.body)).toContain('Remote boom');
  });
});
