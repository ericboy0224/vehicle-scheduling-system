import { HttpErrorResponse } from '@angular/common/http';
import { type ErrorResponse } from '../generated';

export type { ErrorResponse, FieldError } from '../generated';

const unreachableError: ErrorResponse = {
  code: 'unreachable',
  message: 'The backend did not answer.',
  field_errors: [],
};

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
    message: `The backend answered with HTTP status ${status}.`,
    field_errors: [],
  };
}

export function toErrorResponse(error: unknown): ErrorResponse {
  if (error instanceof HttpErrorResponse) {
    if (isErrorResponse(error.error)) {
      return error.error;
    }
    return error.status === 0 ? unreachableError : statusError(error.status);
  }
  return isErrorResponse(error) ? error : unexpectedError;
}

export function rejectWithErrorResponse(error: unknown): never {
  throw toErrorResponse(error);
}
