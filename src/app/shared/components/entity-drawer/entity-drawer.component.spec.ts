import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { EntityDrawerComponent } from './entity-drawer.component';

describe('EntityDrawerComponent', () => {
  it('closes the drawer and navigates when fullPageUrl is set', () => {
    const url = signal<string | null>('/loans/42');
    const drawer = {
      fullPageUrl: url.asReadonly(),
      close: jasmine.createSpy('close')
    };
    const router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl']);
    router.navigateByUrl.and.returnValue(Promise.resolve(true));

    TestBed.configureTestingModule({
      imports: [EntityDrawerComponent],
      providers: [
        { provide: EntityDrawerService, useValue: drawer },
        { provide: Router, useValue: router }
      ]
    });
    TestBed.overrideComponent(EntityDrawerComponent, { set: { template: '' } });

    const component = TestBed.createComponent(EntityDrawerComponent).componentInstance;
    component.openFullPage();

    expect(drawer.close).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/loans/42');
  });

  it('does nothing when fullPageUrl is null', () => {
    const drawer = {
      fullPageUrl: signal<string | null>(null).asReadonly(),
      close: jasmine.createSpy('close')
    };
    const router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl']);

    TestBed.configureTestingModule({
      imports: [EntityDrawerComponent],
      providers: [
        { provide: EntityDrawerService, useValue: drawer },
        { provide: Router, useValue: router }
      ]
    });
    TestBed.overrideComponent(EntityDrawerComponent, { set: { template: '' } });

    const component = TestBed.createComponent(EntityDrawerComponent).componentInstance;
    component.openFullPage();

    expect(drawer.close).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
