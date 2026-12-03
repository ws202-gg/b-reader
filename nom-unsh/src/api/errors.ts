export interface ErrorLabels {
  errBadRequest: string;
  errSessionExpired: string;
  errForbidden: string;
  errNotFound: string;
  errConflict: string;
  errTooLarge: string;
  errRateLimited: string;
  errServerUnavailable: string;
  failed: string;
}

export function describeRequestError(error: unknown, labels: ErrorLabels): string {
  const status =
    typeof error === 'object' && error !== null && 'status' in error && typeof (error as { status: unknown }).status === 'number'
      ? (error as { status: number }).status
      : 0;
  switch (status) {
    case 400:
      return labels.errBadRequest;
    case 401:
      return labels.errSessionExpired;
    case 403:
      return labels.errForbidden;
    case 404:
      return labels.errNotFound;
    case 409:
      return labels.errConflict;
    case 413:
      return labels.errTooLarge;
    case 429:
      return labels.errRateLimited;
    case 502:
    case 503:
    case 504:
      return labels.errServerUnavailable;
    default:
      return labels.failed;
  }
}
