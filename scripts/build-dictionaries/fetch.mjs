// Downloads each source into .cache/dictionaries/, pinned to the version or
// commit in sources.json. Plain Node plus git and npm, so it runs the same on
// Windows: no tar, unzip or curl binaries.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { unzipSync } from 'fflate';

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });

// Returns the directory holding the source's files.
export async function fetchSource(source, cacheDir) {
  const dir = join(cacheDir, source.id);
  const stamp = join(dir, '.fetched');
  const pin = JSON.stringify(source.fetch);
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === pin) return dir;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const { type } = source.fetch;
  if (type === 'npm') {
    const spec = `${source.fetch.package}@${source.fetch.version}`;
    const name = run('npm', ['pack', spec, '--silent'], dir).toString().trim().split(/\r?\n/).pop();
    untar(gunzipSync(readFileSync(join(dir, name))), dir);
  } else if (type === 'git') {
    // A shallow fetch of one exact commit: reproducible without cloning history.
    run('git', ['init', '-q'], dir);
    run('git', ['remote', 'add', 'origin', `https://github.com/${source.fetch.repo}`], dir);
    run('git', ['fetch', '-q', '--depth', '1', 'origin', source.fetch.commit], dir);
    run('git', ['-c', 'advice.detachedHead=false', 'checkout', '-q', 'FETCH_HEAD'], dir);
  } else if (type === 'url') {
    const response = await fetch(source.fetch.url);
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${source.fetch.url}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    // Some upstreams (GeoNames) publish a live file with no versioned URL.
    // A changed hash is worth knowing about, not worth failing the build over.
    if (source.fetch.sha256 && source.fetch.sha256 !== sha256) {
      console.warn(`  ! ${source.id}: content changed upstream (sha256 ${sha256}); update sources.json once reviewed`);
    }
    const file = source.fetch.saveAs ?? source.fetch.url.split('/').pop();
    writeFileSync(join(dir, file), bytes);
    if (file.endsWith('.zip')) for (const [path, data] of Object.entries(unzipSync(bytes))) save(dir, path, data);
  } else if (type === 'manual') {
    // For a download behind a bot check (Sciencebase's Cloudflare page): a
    // person downloads it in a browser and drops it in .cache/dictionaries/downloads/.
    // Unlike a live URL, the hash is the pin, so a different file is refused.
    // Messages name the path relative to the repo: they end up in dataset/README.md.
    const path = join(cacheDir, 'downloads', source.fetch.file);
    const shown = `.cache/dictionaries/downloads/${source.fetch.file}`;
    if (!existsSync(path)) throw new Error(`download ${source.fetch.url} in a browser and save it as ${shown}`);
    const bytes = readFileSync(path);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (sha256 !== source.fetch.sha256) throw new Error(`${shown} has sha256 ${sha256}, expected ${source.fetch.sha256}`);
    if (path.endsWith('.zip')) for (const [entry, data] of Object.entries(unzipSync(bytes))) save(dir, entry, data);
  } else {
    throw new Error(`Unknown fetch type "${type}"`);
  }
  writeFileSync(stamp, pin);
  return dir;
}

export function readZipEntry(zipPath, entry) {
  return Buffer.from(unzipSync(readFileSync(zipPath), { filter: (f) => f.name === entry })[entry]).toString('latin1');
}

function save(dir, path, data) {
  // Archive entries are untrusted: never let one write outside the cache folder.
  if (path.split(/[\\/]/).includes('..') || /^([\\/]|[a-z]:)/i.test(path)) throw new Error(`Unsafe archive path: ${path}`);
  const target = join(dir, path);
  if (path.endsWith('/')) return mkdirSync(target, { recursive: true });
  mkdirSync(join(target, '..'), { recursive: true });
  writeFileSync(target, data);
}

// npm tarballs are plain ustar: 512-byte headers, file data padded to 512.
function untar(buffer, dir) {
  for (let offset = 0; offset + 512 <= buffer.length; ) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const field = (start, length) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');
    const prefix = field(345, 155);
    const name = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const kind = field(156, 1);
    offset += 512;
    if (kind === '0' || kind === '') save(dir, name, buffer.subarray(offset, offset + size));
    offset += Math.ceil(size / 512) * 512;
  }
}
