import { defaultPlugins, defineConfig } from '@hey-api/openapi-ts';

export default defineConfig({
  input: '../contracts/openapi.json',
  output: 'src/app/data-access/generated',
  plugins: [...defaultPlugins, '@hey-api/client-angular', '@hey-api/schemas'],
});
