import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src', import.meta.url));
const forbidden = [
  'Authorization' + 'Lease',
  'process_' + 'nonce',
  'lease_' + 'epoch',
  'validate_in_' + 'frontend',
];

function files(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

for (const path of files(root)) {
  const source = readFileSync(path, 'utf8');
  for (const symbol of forbidden) {
    if (source.includes(symbol)) {
      throw new Error(`Forbidden security-boundary symbol in ${path}: ${symbol}`);
    }
  }
}

console.log('license-core-react security boundary: PASS');
