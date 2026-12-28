import { parseBlobJson } from './api-response.util';

describe('parseBlobJson', () => {
  it('returns the fallback for a missing body', async () => {
    const fallback = { ok: false };
    await expectAsync(parseBlobJson(undefined, fallback)).toBeResolvedTo(fallback);
    await expectAsync(parseBlobJson(null, fallback)).toBeResolvedTo(fallback);
  });

  it('parses valid JSON from a Blob', async () => {
    await expectAsync(parseBlobJson(new Blob(['{"id":4}']), { id: 0 })).toBeResolvedTo({ id: 4 });
  });

  it('returns the fallback for an empty or malformed Blob', async () => {
    const fallback = ['fallback'];
    await expectAsync(parseBlobJson(new Blob(['']), fallback)).toBeResolvedTo(fallback);
    spyOn(console, 'error');
    await expectAsync(parseBlobJson(new Blob(['not-json']), fallback)).toBeResolvedTo(fallback);
    expect(console.error).toHaveBeenCalled();
  });
});
