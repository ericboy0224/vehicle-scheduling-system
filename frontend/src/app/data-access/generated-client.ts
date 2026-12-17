import { HttpClient } from '@angular/common/http';
import { inject, provideAppInitializer } from '@angular/core';
import { apiBaseUrl } from '../core/api-base-url';
import { client } from './generated/client.gen';

export const provideGeneratedClient = () =>
  provideAppInitializer(() => {
    client.setConfig({ baseUrl: apiBaseUrl, httpClient: inject(HttpClient) });
  });
