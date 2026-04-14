import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = join(__dirname, '..', 'fixtures');

export function loadFixture<T>(name: string): T {
  const path = join(FIXTURES_DIR, name);
  return JSON.parse(readFileSync(path, 'utf-8')) as T;
}
