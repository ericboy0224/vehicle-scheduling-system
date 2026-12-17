module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'domain-imports-nothing-above',
      severity: 'error',
      from: { path: '^src/app/domain/' },
      to: { path: '^src/app/(core|data-access|shared|features)/' },
    },
    {
      name: 'domain-imports-no-framework',
      severity: 'error',
      from: { path: '^src/app/domain/' },
      to: { path: '(^|node_modules/)(@angular|rxjs|d3)(/|$)' },
    },
    {
      name: 'core-imports-only-domain',
      severity: 'error',
      from: { path: '^src/app/core/' },
      to: { path: '^src/app/(data-access|shared|features)/' },
    },
    {
      name: 'data-access-imports-only-core-and-domain',
      severity: 'error',
      from: { path: '^src/app/data-access/' },
      to: { path: '^src/app/(shared|features)/' },
    },
    {
      name: 'shared-imports-only-domain',
      severity: 'error',
      from: { path: '^src/app/shared/' },
      to: { path: '^src/app/(core|data-access|features)/' },
    },
    {
      name: 'features-are-isolated',
      severity: 'error',
      from: { path: '(^src/app/features/)([^/]+)/' },
      to: { path: '^$1', pathNot: '^$1$2/' },
    },
    {
      name: 'generated-client-is-private-to-data-access',
      severity: 'error',
      from: { path: '^src/app/', pathNot: '^src/app/data-access/' },
      to: { path: '^src/app/data-access/generated/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
