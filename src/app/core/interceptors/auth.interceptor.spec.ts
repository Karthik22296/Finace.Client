import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { AuthService } from '../services/auth.service';
import { authInterceptor } from './auth.interceptor';
import { of, throwError } from 'rxjs';

describe('authInterceptor', () => {
  let auth: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['getToken', 'refreshToken']);
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
  });

  function run(request: HttpRequest<unknown>, next: (request: HttpRequest<unknown>) => ReturnType<typeof of>) {
    return TestBed.runInInjectionContext(() => authInterceptor(request, next as never));
  }

  it('adds the bearer token to non-auth requests', (done) => {
    auth.getToken.and.returnValue('access-token');
    const request = new HttpRequest('GET', '/api/customers');
    run(request, req => {
      expect(req.headers.get('Authorization')).toBe('Bearer access-token');
      return of(new HttpResponse({ status: 200 }));
    }).subscribe(() => done());
  });

  it('does not attach a token to login, refresh or register requests', (done) => {
    auth.getToken.and.returnValue('access-token');
    const endpoints = ['/api/auth/login', '/api/auth/refresh-token', '/api/auth/register'];
    let completed = 0;
    endpoints.forEach(url => {
      run(new HttpRequest('POST', url), req => {
        expect(req.headers.has('Authorization')).toBeFalse();
        return of(new HttpResponse({ status: 200 }));
      }).subscribe(() => {
        completed++;
        if (completed === endpoints.length) done();
      });
    });
  });

  it('refreshes and retries a non-auth request after a 401', (done) => {
    auth.getToken.and.returnValue('old-token');
    auth.refreshToken.and.returnValue(of('fresh-token'));
    let calls = 0;
    run(new HttpRequest('GET', '/api/customers'), req => {
      calls++;
      if (calls === 1) {
        expect(req.headers.get('Authorization')).toBe('Bearer old-token');
        return throwError(() => new HttpErrorResponse({ status: 401 }));
      }
      expect(req.headers.get('Authorization')).toBe('Bearer fresh-token');
      return of(new HttpResponse({ status: 200 }));
    }).subscribe(() => {
      expect(calls).toBe(2);
      done();
    });
  });

  it('does not start a refresh loop for auth logout 401 responses', (done) => {
    auth.getToken.and.returnValue('access-token');
    run(new HttpRequest('POST', '/api/auth/logout'), () =>
      throwError(() => new HttpErrorResponse({ status: 401 }))
    ).subscribe({
      error: error => {
        expect(error.status).toBe(401);
        expect(auth.refreshToken).not.toHaveBeenCalled();
        done();
      }
    });
  });
});
