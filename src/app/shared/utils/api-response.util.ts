import { HttpErrorResponse } from '@angular/common/http';

/**
 * Utility to parse Blob responses containing JSON returned by generated OpenAPI clients.
 * Safely extracts text from the Blob, parses it, and handles empty responses or parse failures.
 *
 * @param body The Blob response body from the HTTP request
 * @param fallback The fallback value to return if parsing fails or body is empty
 */
export async function parseBlobJson<T>(body: Blob | null | undefined, fallback: T): Promise<T> {
  if (!body) return fallback;
  try {
    const text = await body.text();
    return text ? (JSON.parse(text) as T) : fallback;
  } catch (err) {
    console.error('Failed to parse Blob JSON response:', err);
    return fallback;
  }
}

/**
 * Extracts a user-friendly error message from an HttpErrorResponse payload.
 */
export function extractHttpErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    const body: unknown = err.error;
    if (typeof body === 'object' && body !== null) {
      const record = body as { message?: string; error?: string; errors?: string[] };
      if (record.message?.trim()) return record.message.trim();
      if (record.error?.trim()) return record.error.trim();
      if (Array.isArray(record.errors) && record.errors.length > 0) {
        return record.errors.join(' ');
      }
    }
    if (typeof body === 'string' && body.trim()) {
      return body.trim();
    }
  }
  return fallback;
}
