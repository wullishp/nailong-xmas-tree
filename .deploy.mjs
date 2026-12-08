// Deploy the tree to GitHub Pages via the Git Data API (no git needed locally).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OWNER = 'wullishp';
const REPO = 'nailong-xmas-tree';
const API = 'https://api.github.com';

// --- token from the DSH credential store -------------------------------
const cred = path.join(process.env.USERPROFILE, '.dsh', '.credentials.yaml');
const line = fs.readFileSync(cred, 'utf8').split(/\r?\n/).find((l) => /^\s*GITHUB_TOKEN:/.test(l));
const TOKEN = line.replace(/^\s*GITHUB_TOKEN:\s*/, '').trim();
if (!TOKEN) throw new Error('no token');

const H = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'dsh-deploy',
  'X-GitHub-Api-Version': '2022-11-28',
};

async function api(method, p, body) {
  const res = await fetch(API + p, {
    method,
    headers: { ...H, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-json */ }
  if (!res.ok) {
    const msg = json?.message || text.slice(0, 300);
    const err = new Error(`${method} ${p} -> ${res.status} ${msg}`);
    err.status = res.status;
    err.json = json;
    throw err;
  }
  return json;
}

// --- files to publish ---------------------------------------------------
const SKIP_DIRS = new Set(['.git', 'node_modules', 'shots', '.tools']);
const SKIP_EXT = new Set(['.mjs.bak']);

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.isDirectory()) continue;
    if (SKIP_DIRS.has(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) { walk(abs, base, out); continue; }
    if (SKIP_EXT.has(path.extname(e.name))) continue;
    const rel = path.relative(base, abs).split(path.sep).join('/');
    // server.mjs / start.cmd are local-only helpers, not part of the site
    if (rel === 'server.mjs' || rel === 'start.cmd') continue;
    out.push({ abs, rel, size: fs.statSync(abs).size });
  }
  return out;
}

const files = walk(ROOT);
const totalMB = files.reduce((a, f) => a + f.size, 0) / 1024 / 1024;
console.log(`publishing ${files.length} files, ${totalMB.toFixed(1)} MB`);

// --- clean up the scope probe ------------------------------------------
try { await api('DELETE', `/repos/${OWNER}/__dsh-scope-probe`); console.log('removed probe repo'); }
catch (e) { console.log('probe cleanup:', e.message); }

// --- create repo --------------------------------------------------------
try {
  await api('POST', '/user/repos', {
    name: REPO,
    description: '奶龙圣诞树 · Mellow Christmas Tree — 代码敲出来的圣诞树，支持手势控制',
    private: false,
    has_issues: false,
    has_wiki: false,
    has_projects: false,
  });
  console.log('repo created');
} catch (e) {
  if (e.status === 422) console.log('repo already exists, reusing');
  else throw e;
}

// make sure Pages can read it (repo must be public)
const repo = await api('GET', `/repos/${OWNER}/${REPO}`);
console.log('repo:', repo.full_name, 'private =', repo.private);

// The git-data API refuses to work on a repo with no commits, so seed it with
// one file first; that also creates the default branch.
try {
  await api('GET', `/repos/${OWNER}/${REPO}/git/ref/heads/main`);
  console.log('repo already has commits');
} catch (e) {
  if (e.status === 409 || e.status === 404) {
    await api('PUT', `/repos/${OWNER}/${REPO}/contents/.gitkeep`, {
      message: 'init',
      content: Buffer.from(' ').toString('base64'),
      branch: 'main',
    }).catch(async () => {
      // some tokens lack contents scope; fall back to auto_init style
      await api('PUT', `/repos/${OWNER}/${REPO}/contents/.gitkeep`, {
        message: 'init',
        content: Buffer.from(' ').toString('base64'),
      });
    });
    console.log('seeded empty repo');
  } else throw e;
}

// --- upload blobs -------------------------------------------------------
const tree = [];
let done = 0;
for (const f of files) {
  const buf = fs.readFileSync(f.abs);
  const sha = (await api('POST', `/repos/${OWNER}/${REPO}/git/blobs`, {
    content: buf.toString('base64'),
    encoding: 'base64',
  })).sha;
  tree.push({ path: f.rel, mode: '100644', type: 'blob', sha });
  done++;
  if (done % 5 === 0 || f.size > 1024 * 1024) {
    console.log(`  ${done}/${files.length}  ${f.rel}  ${(f.size / 1024 / 1024).toFixed(2)} MB`);
  }
}
console.log('blobs uploaded:', tree.length);

// --- commit -------------------------------------------------------------
const newTree = await api('POST', `/repos/${OWNER}/${REPO}/git/trees`, { tree });
const commit = await api('POST', `/repos/${OWNER}/${REPO}/git/commits`, {
  message: '奶龙圣诞树：用 81 只 Mellow 堆成的圣诞树，支持手势控制',
  tree: newTree.sha,
});

// create or move the main branch
try {
  await api('POST', `/repos/${OWNER}/${REPO}/git/refs`, {
    ref: 'refs/heads/main',
    sha: commit.sha,
  });
  console.log('branch main created');
} catch (e) {
  if (e.status === 422) {
    await api('PATCH', `/repos/${OWNER}/${REPO}/git/refs/heads/main`, { sha: commit.sha, force: true });
    console.log('branch main updated');
  } else throw e;
}

// --- enable Pages -------------------------------------------------------
try {
  await api('POST', `/repos/${OWNER}/${REPO}/pages`, {
    source: { branch: 'main', path: '/' },
  });
  console.log('Pages enabled');
} catch (e) {
  if (e.status === 409 || e.status === 422) {
    await api('PUT', `/repos/${OWNER}/${REPO}/pages`, { source: { branch: 'main', path: '/' } });
    console.log('Pages updated');
  } else if (e.status === 404 || e.status === 403) {
    console.log('Pages API not permitted:', e.message);
  } else throw e;
}

console.log('\nURL: https://' + OWNER + '.github.io/' + REPO + '/');
fs.writeFileSync(path.join(ROOT, '..', '_deploy-result.json'), JSON.stringify({
  repo: `${OWNER}/${REPO}`,
  url: `https://${OWNER}.github.io/${REPO}/`,
  commit: commit.sha,
  files: tree.length,
}, null, 2));
