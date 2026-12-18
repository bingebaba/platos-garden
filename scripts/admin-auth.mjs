import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { saveAdminCredentials } from './auth.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const [, , username, password] = process.argv;

if (!username || !password) {
  console.error('Usage: node scripts/admin-auth.mjs <username> <new-password>');
  console.error('Sets or resets your local Plato\'s Garden Admin Studio login in .studio-auth.json');
  process.exit(1);
}

try {
  await saveAdminCredentials(rootDir, username, password);
  console.log(`Updated local admin credentials for "${username}" in .studio-auth.json.`);
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
