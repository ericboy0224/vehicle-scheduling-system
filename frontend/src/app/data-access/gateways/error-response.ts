import { HttpErrorResponse } from '@angular/common/http';
import { type ErrorResponse } from '../generated';

export type { ErrorResponse, FieldError } from '../generated';

const unreachableError: ErrorResponse = {
  code: 'unreachable',
  message: 'The backend does not answer. Try again later.',
  field_errors: [],
};

const gatewayStatuses = new Set([0, 502, 503, 504]);

const unexpectedError: ErrorResponse = {
  code: 'unexpected',
  message: 'The request failed in the browser.',
  field_errors: [],
};

export const emptyAnswerError: ErrorResponse = {
  code: 'empty_answer',
  message: 'The backend sent an answer with no body.',
  field_errors: [],
};

function isErrorResponse(error: unknown): error is ErrorResponse {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    'message' in error &&
    'field_errors' in error &&
    Array.isArray(error.field_errors)
  );
}

function statusError(status: number): ErrorResponse {
  return {
    code: 'http_status',
    message: `The backend failed with HTTP status ${status}. Try again later.`,
    field_errors: [],
  };
}

export function toErrorResponse(error: unknown): ErrorResponse {
  if (error instanceof HttpErrorResponse) {
    if (isErrorResponse(error.error)) {
      return error.error;
    }
    return gatewayStatuses.has(error.status) ? unreachableError : statusError(error.status);
  }
  return isErrorResponse(error) ? error : unexpectedError;
}

export function rejectWithErrorResponse(error: unknown): never {
  throw toErrorResponse(error);
}
