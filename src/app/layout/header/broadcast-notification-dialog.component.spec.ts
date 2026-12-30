import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ApiConfiguration } from '../../../api/api-configuration';
import { BroadcastNotificationDialogComponent } from './broadcast-notification-dialog.component';

describe('BroadcastNotificationDialogComponent', () => {
  let component: BroadcastNotificationDialogComponent;
  let http: HttpTestingController;
  let dialogRef: jasmine.SpyObj<MatDialogRef<BroadcastNotificationDialogComponent, boolean>>;
  const rootUrl = 'https://api.example.test';

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj<MatDialogRef<BroadcastNotificationDialogComponent, boolean>>('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [BroadcastNotificationDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialogRef, useValue: dialogRef }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(BroadcastNotificationDialogComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('defaults to info type and marks invalid form fields touched without submitting', () => {
    expect(component.form.controls.type.value).toBe('info');
    expect(component.form.invalid).toBeTrue();

    component.form.setValue({
      title: '   ',
      message: 'Valid message',
      type: 'info',
      linkUrl: ''
    });
    component.submit();

    expect(component.form.controls.title.touched).toBeTrue();
    http.expectNone(`${rootUrl}/api/notifications`);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('posts a trimmed payload and closes dialog with true on success', () => {
    component.form.setValue({
      title: '  Maintenance Window  ',
      message: '  System will restart at midnight.  ',
      type: 'warning',
      linkUrl: '  /audit-logs  '
    });

    component.submit();
    expect(component.isSubmitting()).toBeTrue();

    const req = http.expectOne(`${rootUrl}/api/notifications`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      title: 'Maintenance Window',
      message: 'System will restart at midnight.',
      type: 'warning',
      linkUrl: '/audit-logs'
    });

    req.flush(new Blob([JSON.stringify({ id: '1' })], { type: 'application/json' }));

    expect(component.isSubmitting()).toBeFalse();
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('sends null linkUrl when left blank', () => {
    component.form.setValue({
      title: 'Daily Notice',
      message: 'Please close cash drawers by 6 PM.',
      type: 'success',
      linkUrl: '   '
    });

    component.submit();

    const req = http.expectOne(`${rootUrl}/api/notifications`);
    expect(req.request.body.linkUrl).toBeNull();
    req.flush(new Blob([''], { type: 'application/json' }));
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('shows inline error message and stays open when the API fails', async () => {
    component.form.setValue({
      title: 'Alert',
      message: 'Something needs attention.',
      type: 'error',
      linkUrl: ''
    });

    component.submit();

    const req = http.expectOne(`${rootUrl}/api/notifications`);
    req.flush(new Blob([''], { type: 'text/plain' }), { status: 500, statusText: 'Server Error' });
    await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 60));

    expect(component.isSubmitting()).toBeFalse();
    expect(component.errorMessage()).toBe('Unable to send notification. Please try again.');
    expect(dialogRef.close).not.toHaveBeenCalled();

    component.submit();
    const req2 = http.expectOne(`${rootUrl}/api/notifications`);
    req2.flush(new Blob([JSON.stringify({ message: 'Title is required by server.' })], { type: 'application/json' }), { status: 400, statusText: 'Bad Request' });
    await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 60));

    expect(component.errorMessage()).toBe('Title is required by server.');
  });

  it('rejects titles over 120 characters and messages over 500 characters', () => {
    component.form.controls.title.setValue('A'.repeat(121));
    component.form.controls.message.setValue('B'.repeat(501));

    expect(component.form.controls.title.hasError('maxlength')).toBeTrue();
    expect(component.form.controls.message.hasError('maxlength')).toBeTrue();
    expect(component.form.invalid).toBeTrue();
  });
});
