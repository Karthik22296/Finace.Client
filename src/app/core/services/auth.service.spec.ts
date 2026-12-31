import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let http: HttpTestingController;
  let router: Router;
  const rootUrl = 'https://api.example.test';

  function createService(): AuthService {
    return TestBed.inject(AuthService);
  }

  function createToken(claims: Record<string, unknown>): string {
    const bytes = new TextEncoder().encode(JSON.stringify(claims));
    let binary = '';
    bytes.forEach(byte => binary += String.fromCharCode(byte));
    const payload = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    return `eyJhbGciOiJub25lIn0.${payload}.signature`;
  }

  function validClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      sub: 'user-1',
      email: 'user@example.test',
      name: 'Renée User',
      role: ['Manager'],
      branchId: 7,
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...overrides
    };
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('starts unauthenticated when browser storage is empty', () => {
    const service = createService();
    expect(service.currentUser()).toBeNull();
    expect(service.isAuthenticated()).toBeFalse();
    expect(service.userRole()).toBeNull();
    expect(service.getToken()).toBeNull();
    expect(service.getRefreshToken()).toBeNull();
    expect(service.getRole()).toBeNull();
    expect(service.hasToken()).toBeFalse();
    expect(service.hasRefreshToken()).toBeFalse();
    expect(service.hasValidToken()).toBeFalse();
    expect(service.isTokenExpired()).toBeTrue();
  });

  it('restores a previously stored user from local storage', () => {
    const storedUser = { id: 'u2', fullName: 'Stored User', email: 'stored@example.test', role: 'Admin', roles: ['Admin'], branchId: 4 };
    localStorage.setItem('auth_user', JSON.stringify(storedUser));
    localStorage.setItem('auth_role', 'Admin');
    const service = createService();

    expect(service.currentUser()).toEqual(storedUser);
    expect(service.userRole()).toBe('Admin');
    expect(service.getRole()).toBe('Admin');
  });

  it('falls back to decoding a stored JWT when no serialized user exists', () => {
    const token = createToken(validClaims());
    localStorage.setItem('auth_token', token);
    const service = createService();

    expect(service.currentUser()).toEqual(jasmine.objectContaining({
      id: 'user-1',
      email: 'user@example.test',
      fullName: 'Renée User',
      role: 'Manager',
      roles: ['Manager'],
      branchId: 7
    }));
    expect(service.isAuthenticated()).toBeTrue();
  });

  it('supports alternate and namespaced JWT claims and role strings', () => {
    const token = createToken(validClaims({
      sub: undefined,
      nameid: 'user-2',
      email: undefined,
      name: undefined,
      unique_name: 'Alternate Name',
      role: undefined,
      roles: 'Collector',
      branchId: 'not-a-number'
    }));
    localStorage.setItem('auth_token', token);
    const service = createService();

    expect(service.currentUser()).toEqual(jasmine.objectContaining({
      id: 'user-2',
      fullName: 'Alternate Name',
      roles: ['Collector'],
      role: 'Collector',
      branchId: null
    }));
  });

  it('returns no user for malformed stored user JSON and for invalid JWTs', () => {
    localStorage.setItem('auth_user', '{invalid');
    localStorage.setItem('auth_token', 'not.a.valid.jwt');
    const service = createService();
    expect(service.currentUser()).toBeNull();
    expect(service.isTokenExpired()).toBeTrue();
  });

  it('detects expiration using the configured clock-skew window', () => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('auth_token', createToken(validClaims({ exp: now + 11 })));
    const service = createService();
    expect(service.isTokenExpired()).toBeFalse();

    localStorage.setItem('auth_token', createToken(validClaims({ exp: now + 10 })));
    expect(service.isTokenExpired()).toBeTrue();
  });

  it('logs in with server user details and server-provided roles', (done) => {
    const token = createToken(validClaims());
    const service = createService();
    service.login('karthik', 'secret').subscribe({
      next: result => {
        expect(result).toBeTrue();
        expect(service.getToken()).toBe(token);
        expect(service.getRefreshToken()).toBe('refresh-1');
        expect(service.currentUser()).toEqual(jasmine.objectContaining({
          id: 'server-user',
          fullName: 'Server Display Name',
          role: 'Admin',
          roles: ['Admin', 'Manager'],
          branchId: 7
        }));
        expect(service.isAuthenticated()).toBeTrue();
        done();
      },
      error: done.fail
    });

    const request = http.expectOne(`${rootUrl}/api/auth/login`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ usernameOrEmail: 'karthik', password: 'secret' });
    request.flush(new Blob([JSON.stringify({
      accessToken: token,
      refreshToken: 'refresh-1',
      userId: 'server-user',
      fullName: 'Server Display Name',
      roles: ['Admin', 'Manager']
    })]));
  });

  it('uses roles and identity claims from the JWT when the server omits roles', (done) => {
    const token = createToken(validClaims());
    const service = createService();
    service.login('user', 'password').subscribe({
      next: () => {
        expect(service.currentUser()?.roles).toEqual(['Manager']);
        expect(service.currentUser()?.id).toBe('user-1');
        done();
      },
      error: done.fail
    });
    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify({ token })]));
  });

  it('accepts a JSON string token response and trims wrapping whitespace', (done) => {
    const token = createToken(validClaims());
    const service = createService();
    service.login('user', 'password').subscribe({
      next: () => {
        expect(service.getToken()).toBe(token);
        done();
      },
      error: done.fail
    });
    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify(`  ${token}  `)]));
  });

  it('maps a login response without an access token to a readable error', (done) => {
    const service = createService();
    service.login('user', 'password').subscribe({
      next: () => done.fail('Expected login to fail'),
      error: error => {
        expect(error.message).toBe('Invalid credentials or server error');
        done();
      }
    });
    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify({ roles: [] })]));
  });

  it('maps failed login HTTP requests to a generic credentials error', (done) => {
    const service = createService();
    service.login('user', 'wrong').subscribe({
      next: () => done.fail('Expected login to fail'),
      error: error => {
        expect(error.message).toBe('Invalid credentials or server error');
        done();
      }
    });
    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob(['Unauthorized']), { status: 401, statusText: 'Unauthorized' });
  });

  it('refreshes an access token and preserves the existing refresh token when none is returned', (done) => {
    const oldToken = createToken(validClaims({ exp: Math.floor(Date.now() / 1000) + 5 }));
    const newToken = createToken(validClaims({ name: 'Updated User', exp: Math.floor(Date.now() / 1000) + 7200 }));
    localStorage.setItem('auth_token', oldToken);
    localStorage.setItem('refresh_token', 'refresh-original');
    localStorage.setItem('auth_user', JSON.stringify({ id: 'user-1', email: 'user@example.test', role: 'Manager', roles: ['Manager'], branchId: 7 }));
    const service = createService();

    service.refreshToken().subscribe({
      next: token => {
        expect(token).toBe(newToken);
        expect(service.getToken()).toBe(newToken);
        expect(service.getRefreshToken()).toBe('refresh-original');
        expect(service.currentUser()?.fullName).toBe('Updated User');
        done();
      },
      error: done.fail
    });

    const request = http.expectOne(`${rootUrl}/api/auth/refresh-token`);
    expect(request.request.body).toEqual({ accessToken: oldToken, refreshToken: 'refresh-original' });
    request.flush(new Blob([JSON.stringify({ accessToken: newToken })]));
  });

  it('reuses the in-flight refresh observable for concurrent refresh calls', (done) => {
    const oldToken = createToken(validClaims());
    const newToken = createToken(validClaims({ exp: Math.floor(Date.now() / 1000) + 7200 }));
    localStorage.setItem('auth_token', oldToken);
    localStorage.setItem('refresh_token', 'refresh-shared');
    const service = createService();

    const first = service.refreshToken();
    const second = service.refreshToken();
    expect(first).toBe(second);

    let completed = 0;
    const onNext = (token: string) => {
      expect(token).toBe(newToken);
      completed++;
      if (completed === 2) done();
    };
    first.subscribe(onNext, done.fail);
    second.subscribe(onNext, done.fail);

    http.expectOne(`${rootUrl}/api/auth/refresh-token`).flush(new Blob([JSON.stringify({ accessToken: newToken })]));
  });

  it('logs out and clears local state when refresh is requested without both tokens', (done) => {
    const service = createService();
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    service.refreshToken().subscribe({
      next: () => done.fail('Expected refresh to fail'),
      error: error => {
        expect(error.message).toBe('No refresh token available.');
        expect(service.currentUser()).toBeNull();
        expect(localStorage.getItem('auth_token')).toBeNull();
        expect(navigate).toHaveBeenCalledWith(['/login']);
        done();
      }
    });

    http.expectOne(`${rootUrl}/api/auth/logout`).flush(new Blob(['']));
  });

  it('logs out after a refresh request is rejected with 401', (done) => {
    localStorage.setItem('auth_token', createToken(validClaims()));
    localStorage.setItem('refresh_token', 'expired-refresh');
    const service = createService();
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    service.refreshToken().subscribe({
      next: () => done.fail('Expected refresh to fail'),
      error: error => {
        expect(error.status).toBe(401);
        expect(service.currentUser()).toBeNull();
        http.expectOne(`${rootUrl}/api/auth/logout`).flush(new Blob(['']));
        done();
      }
    });

    http.expectOne(`${rootUrl}/api/auth/refresh-token`).flush(new Blob(['Unauthorized']), { status: 401, statusText: 'Unauthorized' });
  });

  it('does not clear the current session for a non-auth refresh server error', (done) => {
    const token = createToken(validClaims());
    localStorage.setItem('auth_token', token);
    localStorage.setItem('refresh_token', 'refresh-token');
    const service = createService();

    service.refreshToken().subscribe({
      next: () => done.fail('Expected refresh to fail'),
      error: error => {
        expect(error.status).toBe(500);
        expect(service.getToken()).toBe(token);
        expect(service.getRefreshToken()).toBe('refresh-token');
        done();
      }
    });
    http.expectOne(`${rootUrl}/api/auth/refresh-token`).flush(new Blob(['Server Error']), { status: 500, statusText: 'Server Error' });
  });

  it('clears the session and navigates to login on logout', () => {
    localStorage.setItem('auth_token', 'access');
    localStorage.setItem('refresh_token', 'refresh');
    localStorage.setItem('auth_role', 'Admin');
    localStorage.setItem('auth_user', JSON.stringify({ role: 'Admin', roles: ['Admin'] }));
    const service = createService();
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    service.logout();

    expect(localStorage.getItem('auth_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
    expect(localStorage.getItem('auth_role')).toBeNull();
    expect(localStorage.getItem('auth_user')).toBeNull();
    expect(service.currentUser()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
    http.expectOne(`${rootUrl}/api/auth/logout`).flush(new Blob(['']));
  });

  it('decodes namespaced identity and role claims', () => {
    const token = createToken({
      'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier': 'namespaced-user',
      'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress': 'namespaced@example.test',
      'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name': 'Namespaced User',
      'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': ['Admin', 'Manager'],
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    localStorage.setItem('auth_token', token);

    const user = createService().currentUser();

    expect(user).toEqual(jasmine.objectContaining({
      id: 'namespaced-user',
      email: 'namespaced@example.test',
      fullName: 'Namespaced User',
      role: 'Admin',
      roles: ['Admin', 'Manager']
    }));
  });

  it('handles JWTs with no role, branch or numeric expiry claims', () => {
    localStorage.setItem('auth_token', createToken({
      sub: 'minimal-user',
      role: null,
      roles: null,
      branchId: 0,
      exp: 'not-a-number'
    }));

    const service = createService();

    expect(service.currentUser()).toEqual(jasmine.objectContaining({
      id: 'minimal-user',
      role: '',
      roles: [],
      branchId: null,
      tokenExp: undefined
    }));
    expect(service.isTokenExpired()).toBeTrue();
  });

  it('uses the persisted role when the current user has an empty role', () => {
    localStorage.setItem('auth_user', JSON.stringify({
      id: 'stored-user',
      role: '',
      roles: [],
      fullName: 'Stored User'
    }));
    localStorage.setItem('auth_role', 'Manager');

    expect(createService().getRole()).toBe('Manager');
  });

  it('supports a quoted token value inside a JSON string response', (done) => {
    const token = createToken(validClaims());
    const service = createService();

    service.login('user', 'password').subscribe({
      next: () => {
        expect(service.getToken()).toBe(token);
        done();
      },
      error: done.fail
    });

    http.expectOne(`${rootUrl}/api/auth/login`)
      .flush(new Blob([JSON.stringify('"' + token + '"')]));
  });

  it('rejects a missing login response body', (done) => {
    const service = createService();

    service.login('user', 'password').subscribe({
      next: () => done.fail('Expected login to fail without a response body'),
      error: error => {
        expect(error.message).toBe('Invalid credentials or server error');
        done();
      }
    });

    http.expectOne(`${rootUrl}/api/auth/login`).flush(null);
  });

  it('rejects non-object and non-string access token response values', (done) => {
    const service = createService();
    let completed = 0;
    const onError = (error: Error) => {
      expect(error.message).toBe('Invalid credentials or server error');
      completed++;
      if (completed === 2) done();
    };

    service.login('user', 'password').subscribe({ error: onError, next: () => done.fail('Expected an invalid token response') });
    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify([1, 2, 3])]));

    service.login('user', 'password').subscribe({ error: onError, next: () => done.fail('Expected a non-string token to fail') });
    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify({ accessToken: 123 })]));
  });

  it('falls back to an empty role list when the server roles value is not an array', (done) => {
    const token = createToken(validClaims({ role: undefined, roles: ['Collector'] }));
    const service = createService();

    service.login('user', 'password').subscribe({
      next: () => {
        expect(service.currentUser()?.roles).toEqual(['Collector']);
        expect(service.currentUser()?.role).toBe('Collector');
        done();
      },
      error: done.fail
    });

    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify({
      accessToken: token,
      roles: 'not-an-array'
    })]));
  });

  it('clears the refresh-in-progress cache when the response contains no new access token', (done) => {
    const token = createToken(validClaims());
    localStorage.setItem('auth_token', token);
    localStorage.setItem('refresh_token', 'refresh-token');
    const service = createService();

    service.refreshToken().subscribe({
      next: () => done.fail('Expected refresh to reject a response without an access token'),
      error: error => {
        expect(error.message).toBe('Failed to refresh access token.');
        expect(service.getToken()).toBe(token);
        done();
      }
    });

    http.expectOne(`${rootUrl}/api/auth/refresh-token`).flush(new Blob([JSON.stringify({ refreshToken: 'next-refresh' })]));
  });

  it('logs out after a forbidden refresh response', (done) => {
    localStorage.setItem('auth_token', createToken(validClaims()));
    localStorage.setItem('refresh_token', 'forbidden-refresh');
    const service = createService();
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    service.refreshToken().subscribe({
      next: () => done.fail('Expected forbidden refresh to fail'),
      error: error => {
        expect(error.status).toBe(403);
        expect(service.currentUser()).toBeNull();
        expect(navigate).toHaveBeenCalledWith(['/login']);
        http.expectOne(`${rootUrl}/api/auth/logout`).flush(new Blob(['']));
        done();
      }
    });

    http.expectOne(`${rootUrl}/api/auth/refresh-token`).flush(new Blob(['Forbidden']), {
      status: 403,
      statusText: 'Forbidden'
    });
  });

  it('ignores server logout failures after clearing the local session', () => {
    const service = createService();
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    localStorage.setItem('auth_token', 'access');
    localStorage.setItem('refresh_token', 'refresh');

    service.logout();

    expect(service.currentUser()).toBeNull();
    expect(localStorage.getItem('auth_token')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
    http.expectOne(`${rootUrl}/api/auth/logout`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
  });


  it('accepts a raw unquoted token from a non-JSON login response', (done) => {
    const token = createToken(validClaims());
    const service = createService();

    service.login('user', 'password').subscribe({
      next: () => {
        expect(service.getToken()).toBe(token);
        done();
      },
      error: done.fail
    });

    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([token]));
  });

  it('handles a three-part token with an unreadable payload', () => {
    localStorage.setItem('auth_token', 'header.!!!.signature');

    const service = createService();

    expect(service.currentUser()).toBeNull();
    expect(service.isTokenExpired()).toBeTrue();
  });

  it('builds a safe empty-role user when refresh succeeds with an unreadable JWT payload', (done) => {
    const unreadableToken = 'header.!!!.signature';
    localStorage.setItem('auth_token', unreadableToken);
    localStorage.setItem('refresh_token', 'refresh-original');
    const service = createService();

    service.refreshToken().subscribe({
      next: token => {
        expect(token).toBe(unreadableToken);
        expect(service.currentUser()).toEqual(jasmine.objectContaining({ role: '', roles: [], branchId: null }));
        done();
      },
      error: done.fail
    });

    http.expectOne(`${rootUrl}/api/auth/refresh-token`).flush(new Blob([JSON.stringify({
      accessToken: unreadableToken,
      refreshToken: 'refresh-next'
    })]));
  });


  it('clears local user state when setSession cannot decode a token and no user is supplied', () => {
    const service = createService();
    (service as any).setSession('header.!!!.signature', null, null);

    expect(service.currentUser()).toBeNull();
    expect(localStorage.getItem('auth_user')).toBeNull();
    expect(localStorage.getItem('auth_role')).toBeNull();
  });

  it('uses the JWT role when the only server role is an empty string', (done) => {
    const token = createToken(validClaims({ role: 'Manager', roles: [] }));
    const service = createService();

    service.login('user', 'password').subscribe({
      next: () => {
        expect(service.currentUser()?.role).toBe('Manager');
        expect(service.currentUser()?.roles).toEqual(['']);
        done();
      },
      error: done.fail
    });

    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify({
      accessToken: token,
      roles: ['']
    })]));
  });

  it('uses an empty primary role when the server and token both lack roles', (done) => {
    const token = createToken(validClaims({ role: undefined, roles: [] }));
    const service = createService();

    service.login('user', 'password').subscribe({
      next: () => {
        expect(service.currentUser()?.role).toBe('');
        expect(service.currentUser()?.roles).toEqual([]);
        done();
      },
      error: done.fail
    });

    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify({ accessToken: token })]));
  });

  it('falls back to a null branch ID when JWT branch claim is absent', (done) => {
    const token = createToken(validClaims({ branchId: undefined }));
    const service = createService();

    service.login('user', 'password').subscribe({
      next: () => {
        expect(service.currentUser()?.branchId).toBeNull();
        done();
      },
      error: done.fail
    });

    http.expectOne(`${rootUrl}/api/auth/login`).flush(new Blob([JSON.stringify({ accessToken: token })]));
  });

  it('checks expiration only after confirming the access token exists', () => {
    const token = createToken(validClaims({ exp: Math.floor(Date.now() / 1000) + 3600 }));
    localStorage.setItem('auth_token', token);
    const service = createService();

    expect(service.hasValidToken()).toBeTrue();
    localStorage.removeItem('auth_token');
    expect(service.hasValidToken()).toBeFalse();
  });

  it('evaluates hasAnyRole against empty lists and stored role fallback', () => {
    localStorage.setItem('auth_role', 'Manager');
    const service = createService();

    expect(service.hasAnyRole([])).toBeTrue();
    expect(service.hasAnyRole(['owner', 'manager'])).toBeTrue();
    expect(service.hasAnyRole(['owner'])).toBeFalse();
  });

  it('evaluates hasAnyRole against user roles and primary role', () => {
    const token = createToken(validClaims({ role: 'Accountant', roles: ['Owner', 'Accountant'] }));
    localStorage.setItem('auth_token', token);
    localStorage.setItem('auth_user', JSON.stringify({ id: 'u1', email: 'u1@example.test', role: 'Accountant', roles: ['Owner'], branchId: 1 }));
    const serviceWithUser = createService();

    expect(serviceWithUser.hasAnyRole(['owner'])).toBeTrue();
    expect(serviceWithUser.hasAnyRole(['accountant'])).toBeTrue();
    expect(serviceWithUser.hasAnyRole(['agent'])).toBeFalse();
  });

  it('calls forgot-password and reset-password endpoints with expected payloads', () => {
    const service = createService();
    let forgotRes: { message?: string } | undefined;
    let resetRes: { message?: string } | undefined;

    service.forgotPassword('agent@example.test').subscribe(res => (forgotRes = res));
    const forgotReq = http.expectOne(`${rootUrl}/api/auth/forgot-password`);
    expect(forgotReq.request.method).toBe('POST');
    expect(forgotReq.request.body).toEqual({ emailOrUsernameOrMobile: 'agent@example.test' });
    forgotReq.flush({ message: 'Sent.' });
    expect(forgotRes?.message).toBe('Sent.');

    service.resetPassword('agent@example.test', 'tok-1', 'newpass123').subscribe(res => (resetRes = res));
    const resetReq = http.expectOne(`${rootUrl}/api/auth/reset-password`);
    expect(resetReq.request.method).toBe('POST');
    expect(resetReq.request.body).toEqual({
      emailOrUsernameOrMobile: 'agent@example.test',
      token: 'tok-1',
      newPassword: 'newpass123'
    });
    resetReq.flush({ message: 'Reset ok.' });
    expect(resetRes?.message).toBe('Reset ok.');
  });

});
