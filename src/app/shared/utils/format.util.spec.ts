import { formatFileSize } from './format.util';

describe('formatFileSize', () => {
  it('returns zero KB for zero, negative and non-finite falsey input', () => {
    expect(formatFileSize(0)).toBe('0 KB');
    expect(formatFileSize(-1)).toBe('0 KB');
  });

  it('rounds sizes to the nearest KB', () => {
    expect(formatFileSize(1)).toBe('0 KB');
    expect(formatFileSize(512)).toBe('1 KB');
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(1536)).toBe('2 KB');
  });

  it('uses one decimal place for MB values above 1024 KB', () => {
    expect(formatFileSize(1024 * 1024)).toBe('1024 KB');
    expect(formatFileSize(1024 * 1025)).toBe('1.0 MB');
    expect(formatFileSize(1024 * 2500)).toBe('2.4 MB');
  });
});
