import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, provideAppInitializer } from '@angular/core';
import { apiBaseUrl } from '../core/api-base-url';
import { client } from './generated/client.gen';

function keepHttpError(error: unknown, response: unknown): unknown {
  return response instanceof HttpErrorResponse ? response : error;
}

export const provideGeneratedClient = () =>
  provideAppInitializer(() => {
    client.setConfig({ baseUrl: apiBaseUrl, httpClient: inject(HttpClient) });
    if (!client.interceptors.error.exists(keepHttpError)) {
      client.interceptors.error.use(keepHttpError);
    }
  });
