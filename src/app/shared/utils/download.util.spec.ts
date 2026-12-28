import { downloadBlob } from './download.util';

describe('downloadBlob', () => {
  it('creates, clicks, removes and revokes a temporary download link', () => {
    const createUrl = spyOn(window.URL, 'createObjectURL').and.returnValue('blob:test-url');
    const revokeUrl = spyOn(window.URL, 'revokeObjectURL');
    const click = spyOn(HTMLAnchorElement.prototype, 'click');
    const blob = new Blob(['report']);

    downloadBlob(blob, 'report.csv');

    expect(createUrl).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalled();
    expect(revokeUrl).toHaveBeenCalledWith('blob:test-url');
    expect(document.querySelector('a[download="report.csv"]')).toBeNull();
  });
});
