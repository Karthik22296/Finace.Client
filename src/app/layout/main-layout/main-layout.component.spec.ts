import { TestBed } from '@angular/core/testing';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { of } from 'rxjs';
import { MainLayoutComponent } from './main-layout.component';

describe('MainLayoutComponent', () => {
  function createFixture(matches: boolean) {
    const observer = jasmine.createSpyObj<BreakpointObserver>('BreakpointObserver', ['observe']);
    observer.observe.and.returnValue(of({ matches, breakpoints: {} } as BreakpointState));
    TestBed.configureTestingModule({
      imports: [MainLayoutComponent],
      providers: [{ provide: BreakpointObserver, useValue: observer }]
    });
    TestBed.overrideComponent(MainLayoutComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(MainLayoutComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('closes the sidenav and switches to overlay mode on handset/tablet breakpoints', () => {
    const fixture = createFixture(true);
    expect(fixture.componentInstance.isSidenavOpened).toBeFalse();
    expect(fixture.componentInstance.sidenavMode).toBe('over');
  });

  it('opens the sidenav in side mode on larger screens', () => {
    const fixture = createFixture(false);
    expect(fixture.componentInstance.isSidenavOpened).toBeTrue();
    expect(fixture.componentInstance.sidenavMode).toBe('side');
  });
});
