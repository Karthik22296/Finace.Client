import { Location } from '@angular/common';
import { ParamMap, Router } from '@angular/router';

/**
 * Shared navigation-back utility.
 * Falls back to the given route when there is no browser history.
 */
export function goBack(location: Location, router: Router, fallbackRoute = '/dashboard'): void {
  if (window.history.length > 1) {
    location.back();
  } else {
    void router.navigate([fallbackRoute]);
  }
}

/**
 * Parses a positive integer query parameter, returning null when missing or invalid.
 */
export function parsePositiveIntParam(params: ParamMap, key: string): number | null {
  const parsed = Number(params.get(key));
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}
