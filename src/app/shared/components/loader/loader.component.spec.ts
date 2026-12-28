import { TestBed } from '@angular/core/testing';
import { LoaderService } from '../../../core/services/loader.service';
import { LoaderComponent } from './loader.component';

describe('LoaderComponent', () => {
  it('shows the overlay only while the loader service is active', () => {
    const fixture = TestBed.createComponent(LoaderComponent);
    const loader = TestBed.inject(LoaderService);

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.global-loader-overlay')).toBeNull();

    loader.show();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.global-loader-overlay')).not.toBeNull();

    loader.hide();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.global-loader-overlay')).toBeNull();
  });
});
