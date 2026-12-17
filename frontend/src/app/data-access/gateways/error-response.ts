import { type ErrorResponse } from '../generated';

export type { ErrorResponse, FieldError } from '../generated';

const unreachableError: ErrorResponse = {
  code: 'unreachable',
  message: 'The backend did not answer.',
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

export function toErrorResponse(error: unknown): ErrorResponse {
  return isErrorResponse(error) ? error : unreachableError;
}
