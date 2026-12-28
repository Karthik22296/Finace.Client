import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { ApiConfiguration } from '../api/api-configuration';
import { appConfig } from './app.config';
import { routes } from './app.routes';

describe('appConfig', () => {
  it('registers the application router, HTTP client and API base URL', () => {
    TestBed.configureTestingModule({ providers: [...appConfig.providers] });

    expect(TestBed.inject(Router)).toBeTruthy();
    expect(TestBed.inject(HttpClient)).toBeTruthy();
    const api = TestBed.inject(ApiConfiguration);
    expect(api.rootUrl).toBeTruthy();
    expect(appConfig.providers.length).toBeGreaterThanOrEqual(5);
    expect(routes.length).toBeGreaterThan(0);
  });
});
