const { spawnSync } = require('node:child_process');
const { devNull } = require('node:os');

// Client generation needs a syntactically valid datasource but never connects.
const result = spawnSync(
  process.execPath,
  [
    require
      .resolve('prisma/package.json')
      .replace(/package\.json$/, 'build/index.js'),
    'generate',
  ],
  {
    env: {
      ...process.env,
      DOTENV_CONFIG_PATH: devNull,
      DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused',
    },
    stdio: 'inherit',
  },
);
process.exitCode = result.status ?? 1;
