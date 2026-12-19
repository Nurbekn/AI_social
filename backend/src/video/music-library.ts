import { randomUUID } from 'node:crypto';
import { link, lstat, mkdir, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const libraryRoot = resolve('data/music-library');
export const MUSIC_LIBRARY_MAX_BYTES = 10 * 1024 ** 2;
const uuid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const filenamePattern = new RegExp(`^(${uuid})--(.+)$`, 'u');

export function isMusicUploadName(name: string): boolean {
  return /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _().'-]{0,79}\.mp3$/iu.test(name) &&
    Buffer.byteLength(name) <= 180;
}

function track(filename: string) {
  const name = filenamePattern.exec(filename)?.[2];
  return name && isMusicUploadName(name) ? { filename, title: name.slice(0, -4) } : undefined;
}

async function checkDirectory() {
  const info = await lstat(libraryRoot);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Invalid music library folder');
}

export async function listMusicTracks() {
  try {
    await checkDirectory();
    const entries = await readdir(libraryRoot, { withFileTypes: true });
    return entries.flatMap((entry) => {
      const saved = entry.isFile() ? track(entry.name) : undefined;
      return saved ? [saved] : [];
    }).sort((a, b) => a.title.localeCompare(b.title) || a.filename.localeCompare(b.filename));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export async function musicLibraryPath(filename: string) {
  if (!track(filename)) throw new Error('Invalid music library filename');
  await checkDirectory();
  const path = resolve(libraryRoot, filename);
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.size === 0 || info.size > MUSIC_LIBRARY_MAX_BYTES)
    throw new Error('Invalid music library track');
  return path;
}

export async function saveMusicTrack(stagedPath: string, originalName: string) {
  if (!isMusicUploadName(originalName)) throw new Error('Invalid MP3 filename');
  const filename = `${randomUUID()}--${originalName}`;
  await mkdir(libraryRoot, { recursive: true, mode: 0o700 });
  await checkDirectory();
  // Publish the already validated staged upload atomically without overwriting saved music.
  await link(stagedPath, resolve(libraryRoot, filename));
  return { filename, title: originalName.slice(0, -4) };
}
