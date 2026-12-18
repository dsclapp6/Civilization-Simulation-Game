// Both Workers Builds projects use this repository. Supply an explicit asset
// directory for versions upload (PR previews), preserving each project's own
// name and production routes. Local builds need only the contents of dist/.
import { existsSync, writeFileSync } from 'node:fs';

const name = process.env.WRANGLER_CI_OVERRIDE_NAME;
if (name && !['wrangler.json', 'wrangler.jsonc', 'wrangler.toml'].some(file => existsSync(file))) {
  const config = { name, compatibility_date: '2026-01-01', assets: { directory: './dist' } };
  writeFileSync('wrangler.json', JSON.stringify(config, null, 2) + '\n', { flag: 'wx' });
}
