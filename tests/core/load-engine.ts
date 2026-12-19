import { readFileSync } from 'node:fs';
import { installEngine } from '../../src/engine/kernels';

await installEngine(Uint8Array.from(readFileSync('src/engine/core.wasm')).buffer);
