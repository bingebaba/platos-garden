import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTags, serializeFrontmatter, slugify } from './markdown.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const title = (args[0] || '').trim();
const rawTags = (args[1] || 'philosophy').trim();

if (!title) {
  console.error('Usage: node scripts/new-essay.mjs "Essay Title" "philosophy, ethics"');
  process.exit(1);
}

const tags = parseTags(rawTags).map((t) => t.label);
const slug = slugify(title);
const today = new Date().toISOString().slice(0, 10);
const targetPath = path.join(rootDir, 'writings', `${slug}.md`);

try {
  await fs.access(targetPath);
  console.error(`File already exists: writings/${slug}.md`);
  process.exit(1);
} catch {}

const starterBody = `Begin your opening paragraph here.

## First Section

Develop your argument clearly. Use footnotes[^1] for citations or margin notes.

> Quotations stand apart cleanly.
> — Author

---

## Closing Note

Bring the piece to a concise close.

[^1]: Source or brief note.
`;

const content = serializeFrontmatter(
  {
    title,
    subtitle: 'A concise one-sentence summary',
    tags,
    date: today,
    featured: false
  },
  starterBody
);

await fs.mkdir(path.dirname(targetPath), { recursive: true });
await fs.writeFile(targetPath, content, 'utf8');
console.log(`Created writings/${slug}.md with tags: ${tags.join(', ')}`);
