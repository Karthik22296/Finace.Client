import { TestBed } from '@angular/core/testing';
import { LoaderService } from './loader.service';

describe('LoaderService', () => {
  it('starts hidden and toggles loading state', () => {
    const service = TestBed.inject(LoaderService);
    expect(service.isLoading()).toBeFalse();
    service.show();
    expect(service.isLoading()).toBeTrue();
    service.hide();
    expect(service.isLoading()).toBeFalse();
  });
});
