import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { LOADER_SHOW_DELAY_MS, LoaderService } from './loader.service';

describe('LoaderService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  it('starts hidden and tracks pending loading state immediately', () => {
    const service = TestBed.inject(LoaderService);
    expect(service.isLoading()).toBeFalse();
    expect(service.isBarVisible()).toBeFalse();

    service.show();
    expect(service.isLoading()).toBeTrue();

    service.hide();
    expect(service.isLoading()).toBeFalse();

    // Extra hide calls do not go below zero
    service.hide();
    expect(service.isLoading()).toBeFalse();
  });

  it('delays showing the progress bar to prevent flicker on fast requests', fakeAsync(() => {
    const service = TestBed.inject(LoaderService);

    service.show();
    expect(service.isBarVisible()).toBeFalse();

    tick(LOADER_SHOW_DELAY_MS - 1);
    expect(service.isBarVisible()).toBeFalse();

    tick(1);
    expect(service.isBarVisible()).toBeTrue();

    service.hide();
    expect(service.isBarVisible()).toBeFalse();
  }));

  it('never shows the progress bar when a fast request finishes before the delay', fakeAsync(() => {
    const service = TestBed.inject(LoaderService);

    service.show();
    tick(50);
    service.hide();

    tick(LOADER_SHOW_DELAY_MS);
    expect(service.isBarVisible()).toBeFalse();
  }));

  it('keeps the progress bar visible until all concurrent requests finish', fakeAsync(() => {
    const service = TestBed.inject(LoaderService);

    service.show();
    service.show();
    tick(LOADER_SHOW_DELAY_MS);
    expect(service.isBarVisible()).toBeTrue();

    service.hide();
    expect(service.isLoading()).toBeTrue();
    expect(service.isBarVisible()).toBeTrue();

    service.hide();
    expect(service.isLoading()).toBeFalse();
    expect(service.isBarVisible()).toBeFalse();
  }));
});
