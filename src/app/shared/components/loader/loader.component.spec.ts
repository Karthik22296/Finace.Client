import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { LOADER_SHOW_DELAY_MS, LoaderService } from '../../../core/services/loader.service';
import { LoaderComponent } from './loader.component';

describe('LoaderComponent', () => {
  it('renders a non-blocking top progress bar only after the show delay', fakeAsync(() => {
    const fixture = TestBed.createComponent(LoaderComponent);
    const loader = TestBed.inject(LoaderService);

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.global-progress-track')).toBeNull();
    expect(fixture.nativeElement.querySelector('.global-loader-overlay')).toBeNull();

    loader.show();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.global-progress-track')).toBeNull();

    tick(LOADER_SHOW_DELAY_MS);
    fixture.detectChanges();
    const bar = fixture.nativeElement.querySelector('.global-progress-track') as HTMLElement | null;
    expect(bar).not.toBeNull();
    expect(getComputedStyle(bar!).pointerEvents).toBe('none');

    loader.hide();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.global-progress-track')).toBeNull();
  }));
});
