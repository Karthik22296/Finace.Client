import { Step1CustomerDetailsComponent } from './step1-customer-details.component';

describe('Step1CustomerDetailsComponent', () => {
  it('emits photo-selection events', () => {
    const component = new Step1CustomerDetailsComponent();
    const photoSelected = jasmine.createSpy('photoSelected');
    component.photoSelected.subscribe(photoSelected);
    const event = new Event('change');

    component.photoSelected.emit(event);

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
