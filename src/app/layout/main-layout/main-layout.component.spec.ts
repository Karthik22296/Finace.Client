import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Title } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';
import { ActiveConfigResponse, CompanyConfigService } from '../../core/services/company-config.service';
import { DEFAULT_SERVICE_FLAGS, FeatureFlagsService } from '../../core/services/feature-flags.service';
import { MainLayoutComponent } from './main-layout.component';

describe('MainLayoutComponent', () => {
  function createFixture(options?: { companyName?: string; failLoad?: boolean; isMobile?: boolean }) {
    const settingsSignal = signal<{ companyName: string } | null>(null);
    const companyConfig = {
      settings: settingsSignal.asReadonly(),
      loadActiveConfig: jasmine.createSpy('loadActiveConfig').and.callFake(() => {
        if (options?.failLoad) {
          return throwError(() => new Error('network error'));
        }
        if (options?.companyName) {
          settingsSignal.set({ companyName: options.companyName });
        }
        return of({ settings: { companyName: options?.companyName ?? '' } } as ActiveConfigResponse);
      })
    };
    const featureFlags = {
      loadFlags: jasmine.createSpy('loadFlags').and.returnValue(of(DEFAULT_SERVICE_FLAGS))
    };
    const titleService = jasmine.createSpyObj<Title>('Title', ['setTitle']);
    const breakpointObserver = {
      observe: jasmine.createSpy('observe').and.returnValue(of({ matches: options?.isMobile ?? false, breakpoints: {} }))
    };

    TestBed.configureTestingModule({
      imports: [MainLayoutComponent],
      providers: [
        { provide: CompanyConfigService, useValue: companyConfig },
        { provide: FeatureFlagsService, useValue: featureFlags },
        { provide: Title, useValue: titleService },
        { provide: BreakpointObserver, useValue: breakpointObserver }
      ]
    });
    TestBed.overrideComponent(MainLayoutComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(MainLayoutComponent);
    fixture.detectChanges();
    return { fixture, companyConfig, titleService };
  }

  it('keeps the overlay sidenav closed by default', () => {
    const { fixture } = createFixture();
    expect(fixture.componentInstance.isSidenavOpen()).toBeFalse();
  });

  it('loads active company configuration once on init and updates document title', () => {
    const { companyConfig, titleService } = createFixture({ companyName: 'Acme Daily Finance' });
    expect(companyConfig.loadActiveConfig).toHaveBeenCalledTimes(1);
    expect(titleService.setTitle).toHaveBeenCalledWith('Acme Daily Finance');
  });

  it('ignores company configuration load errors silently', () => {
    const { fixture, companyConfig, titleService } = createFixture({ failLoad: true });
    expect(companyConfig.loadActiveConfig).toHaveBeenCalledTimes(1);
    expect(titleService.setTitle).not.toHaveBeenCalled();
    expect(fixture.componentInstance.isSidenavOpen()).toBeFalse();
  });

  it('closes the entity drawer when sidenav opens or drawer emits closed', () => {
    const { fixture } = createFixture();
    const closeSpy = spyOn(fixture.componentInstance.entityDrawer, 'close');

    fixture.componentInstance.onNavToggle(true);
    expect(fixture.componentInstance.isSidenavOpen()).toBeTrue();
    expect(closeSpy).toHaveBeenCalledTimes(1);

    fixture.componentInstance.onNavToggle(false);
    expect(fixture.componentInstance.isSidenavOpen()).toBeFalse();
    expect(closeSpy).toHaveBeenCalledTimes(1);

    fixture.componentInstance.onEntityDrawerOpenedChange(true);
    expect(closeSpy).toHaveBeenCalledTimes(1);

    fixture.componentInstance.onEntityDrawerOpenedChange(false);
    expect(closeSpy).toHaveBeenCalledTimes(2);
  });

  it('keeps the sidenav open on nav clicks on desktop', () => {
    const { fixture } = createFixture({ isMobile: false });
    fixture.componentInstance.isSidenavOpen.set(true);

    fixture.componentInstance.onNavClick();
    expect(fixture.componentInstance.isSidenavOpen()).toBeTrue();
  });

  it('auto-closes the sidenav on nav clicks on mobile', () => {
    const { fixture } = createFixture({ isMobile: true });
    fixture.componentInstance.isSidenavOpen.set(true);

    fixture.componentInstance.onNavClick();
    expect(fixture.componentInstance.isSidenavOpen()).toBeFalse();
  });
});
