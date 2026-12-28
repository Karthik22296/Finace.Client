import { TestBed } from '@angular/core/testing';
import { HttpRequest, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { LoaderService } from '../services/loader.service';
import { loaderInterceptor } from './loader.interceptor';

describe('loaderInterceptor', () => {
  let loader: jasmine.SpyObj<LoaderService>;

  beforeEach(() => {
    loader = jasmine.createSpyObj<LoaderService>('LoaderService', ['show', 'hide']);
    TestBed.configureTestingModule({ providers: [{ provide: LoaderService, useValue: loader }] });
  });

  it('shows and hides the loader after a successful response', (done) => {
    TestBed.runInInjectionContext(() =>
      loaderInterceptor(new HttpRequest('GET', '/api/test'), () => of(new HttpResponse({ status: 200 })))
    ).subscribe({
      complete: () => {
        setTimeout(() => {
          expect(loader.show).toHaveBeenCalledTimes(1);
          expect(loader.hide).toHaveBeenCalledTimes(1);
          done();
        });
      }
    });
  });

  it('hides the loader when the request fails', (done) => {
    TestBed.runInInjectionContext(() =>
      loaderInterceptor(new HttpRequest('GET', '/api/test'), () => throwError(() => new Error('network')))
    ).subscribe({
      error: () => {
        setTimeout(() => {
          expect(loader.show).toHaveBeenCalledTimes(1);
          expect(loader.hide).toHaveBeenCalledTimes(1);
          done();
        });
      }
    });
  });
});
