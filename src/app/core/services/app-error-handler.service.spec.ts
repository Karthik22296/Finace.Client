import { AppErrorHandler } from './app-error-handler.service';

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
});
