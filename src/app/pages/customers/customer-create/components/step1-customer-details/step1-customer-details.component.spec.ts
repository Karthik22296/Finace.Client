import { Step1CustomerDetailsComponent } from './step1-customer-details.component';

describe('Step1CustomerDetailsComponent', () => {
  it('emits navigation and photo-selection events', () => {
    const component = new Step1CustomerDetailsComponent();
    const next = jasmine.createSpy('next');
    const cancel = jasmine.createSpy('cancel');
    const photoSelected = jasmine.createSpy('photoSelected');
    component.next.subscribe(next);
    component.cancel.subscribe(cancel);
    component.photoSelected.subscribe(photoSelected);
    const event = new Event('change');

    component.next.emit();
    component.cancel.emit();
    component.photoSelected.emit(event);

    expect(next).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(photoSelected).toHaveBeenCalledWith(event);
  });

  it('delegates photo upload activation to the hidden file input', () => {
    const component = new Step1CustomerDetailsComponent();
    const input = document.createElement('input');
    const click = spyOn(input, 'click');

    component.triggerPhotoUpload(input);

    expect(click).toHaveBeenCalledTimes(1);
  });
});
