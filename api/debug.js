import fs from 'node:fs';
import path from 'node:path';

export default function handler(req, res) {
  const cwd = process.cwd();
  const candidates = [
    path.join(cwd, 'netlify/data'),
    path.join(cwd, '../netlify/data'),
    '/var/task/netlify/data',
    '/var/task/api/../netlify/data',
    path.join(cwd, 'api/data'),
    '/var/task/api/data',
  ];
  const results = {};
  for (const c of candidates) {
    try {
      const exists = fs.existsSync(c);
      results[c] = exists ? fs.readdirSync(c) : 'not found';
    } catch(e) {
      results[c] = 'error: ' + e.message;
    }
  }
  res.json({ cwd, candidates: results });
}
