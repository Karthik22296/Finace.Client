import { PhoneFormatPipe } from './phone-format.pipe';

describe('PhoneFormatPipe', () => {
  const pipe = new PhoneFormatPipe();

  it('returns N/A for missing values', () => {
    expect(pipe.transform()).toBe('N/A');
    expect(pipe.transform(null)).toBe('N/A');
    expect(pipe.transform('')).toBe('N/A');
  });

  it('formats exactly ten digits after removing punctuation', () => {
    expect(pipe.transform('9876543210')).toBe('98765 43210');
    expect(pipe.transform('98765-43210')).toBe('98765 43210');
    expect(pipe.transform('+91 98765-43210')).toBe('+91 98765-43210');
  });

  it('preserves values that do not contain exactly ten digits', () => {
    expect(pipe.transform('12345')).toBe('12345');
    expect(pipe.transform('123456789012')).toBe('123456789012');
  });
});
