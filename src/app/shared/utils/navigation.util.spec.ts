import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { goBack } from './navigation.util';

describe('goBack', () => {
  let location: jasmine.SpyObj<Location>;
  let router: jasmine.SpyObj<Router>;

  beforeEach(() => {
    location = jasmine.createSpyObj<Location>('Location', ['back']);
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
  });

  it('uses browser history when there is a previous page', () => {
    spyOnProperty(window.history, 'length', 'get').and.returnValue(2);

    goBack(location, router);

    expect(location.back).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('navigates to the fallback when there is no previous page', () => {
    spyOnProperty(window.history, 'length', 'get').and.returnValue(1);

    goBack(location, router);

    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('uses a caller-supplied fallback route', () => {
    spyOnProperty(window.history, 'length', 'get').and.returnValue(0);

    goBack(location, router, '/customers');

    expect(router.navigate).toHaveBeenCalledWith(['/customers']);
  });
});
