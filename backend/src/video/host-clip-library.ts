import { randomUUID } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

export const HOST_CLIP_MAX_BYTES = 25 * 1024 * 1024;
export const HOST_CLIP_STYLIZE_OPTIONS = ['none', 'dark_noir', 'cyber_dark'] as const;
export type HostClipStylize = (typeof HOST_CLIP_STYLIZE_OPTIONS)[number];
export const HOST_CLIP_ROLES = ['hook', 'outro', 'both'] as const;
export type HostClipRole = (typeof HOST_CLIP_ROLES)[number];

export interface HostClipItem {
  id: string;
  filename: string;
  title: string;
  role: HostClipRole;
  createdAt: string;
}

export interface HostClipIndex {
  stylize: HostClipStylize;
  clips: HostClipItem[];
}

const HOST_CLIPS_DIR = resolve(process.cwd(), 'data', 'host-clips');
const INDEX_PATH = resolve(HOST_CLIPS_DIR, 'index.json');

export function isHostClipStylize(value: unknown): value is HostClipStylize {
  return typeof value === 'string' && (HOST_CLIP_STYLIZE_OPTIONS as readonly string[]).includes(value);
}

export function isHostClipRole(value: unknown): value is HostClipRole {
  return typeof value === 'string' && (HOST_CLIP_ROLES as readonly string[]).includes(value);
}

export function isHostClipUploadName(name: string): boolean {
  return typeof name === 'string' && /\.mp4$/i.test(name.trim());
}

async function readIndex(): Promise<HostClipIndex> {
  try {
    const raw = await readFile(INDEX_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<HostClipIndex>;
    const stylize: HostClipStylize = isHostClipStylize(parsed.stylize) ? parsed.stylize : 'dark_noir';
    const clips = Array.isArray(parsed.clips)
      ? parsed.clips
          .filter(
            (item): item is HostClipItem =>
              Boolean(
                item &&
                  typeof item === 'object' &&
                  typeof item.id === 'string' &&
                  /^[0-9a-f-]{36}$/i.test(item.id) &&
                  typeof item.filename === 'string' &&
                  /^[0-9a-f-]{36}\.mp4$/i.test(item.filename),
              ),
          )
          .map((item) => ({
            ...item,
            role: isHostClipRole(item.role) ? item.role : 'both',
          }))
      : [];
    return { stylize, clips };
  } catch {
    return { stylize: 'dark_noir', clips: [] };
  }
}

async function writeIndex(index: HostClipIndex): Promise<void> {
  await mkdir(HOST_CLIPS_DIR, { recursive: true, mode: 0o700 });
  await writeFile(INDEX_PATH, JSON.stringify(index, null, 2), { mode: 0o600 });
}

export async function listHostClips(): Promise<HostClipIndex> {
  const index = await readIndex();
  const existing: HostClipItem[] = [];
  for (const clip of index.clips) {
    const filePath = resolve(HOST_CLIPS_DIR, clip.filename);
    const info = await lstat(filePath).catch(() => null);
    if (info?.isFile() && !info.isSymbolicLink() && info.size > 0) {
      existing.push(clip);
    }
  }
  return { stylize: index.stylize, clips: existing };
}

export async function saveHostClip(
  stagedPath: string,
  originalname: string,
  stylize?: HostClipStylize,
  role: HostClipRole = 'both',
): Promise<{ clip: HostClipItem; stylize: HostClipStylize }> {
  await mkdir(HOST_CLIPS_DIR, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const filename = `${id}.mp4`;
  const dest = resolve(HOST_CLIPS_DIR, filename);
  await copyFile(stagedPath, dest);

  const cleanTitle = basename(originalname || 'Host Clip')
    .replace(/\.mp4$/i, '')
    .replace(/[^\p{L}\p{N}\s_-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'Host Clip';

  const clipRole: HostClipRole = isHostClipRole(role) ? role : 'both';
  const clip: HostClipItem = {
    id,
    filename,
    title: cleanTitle,
    role: clipRole,
    createdAt: new Date().toISOString(),
  };

  const index = await readIndex();
  const nextStylize = stylize && isHostClipStylize(stylize) ? stylize : index.stylize;
  // Replace previous clip with the same dedicated role ('hook' or 'outro') so slots stay clean
  const replaced = clipRole === 'both' ? [] : index.clips.filter((c) => c.role === clipRole);
  const kept = clipRole === 'both' ? index.clips : index.clips.filter((c) => c.role !== clipRole);
  await writeIndex({
    stylize: nextStylize,
    clips: [clip, ...kept].slice(0, 10),
  });
  await Promise.all(
    replaced.map((old) => rm(resolve(HOST_CLIPS_DIR, old.filename), { force: true }).catch(() => undefined)),
  );
  return { clip, stylize: nextStylize };
}

export async function updateHostClipStylize(
  stylize: HostClipStylize,
): Promise<{ stylize: HostClipStylize }> {
  const index = await readIndex();
  await writeIndex({ ...index, stylize });
  return { stylize };
}

export async function deleteHostClip(id: string): Promise<{ deleted: true }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    throw new Error('Invalid host clip ID');
  }
  const index = await readIndex();
  const target = index.clips.find((c) => c.id === id);
  const nextClips = index.clips.filter((c) => c.id !== id);
  await writeIndex({ ...index, clips: nextClips });
  if (target) {
    await rm(resolve(HOST_CLIPS_DIR, target.filename), { force: true }).catch(() => undefined);
  }
  return { deleted: true };
}

export async function hostClipPath(idOrFilename: string): Promise<string> {
  const clean = idOrFilename.replace(/\.mp4$/i, '');
  if (!/^[0-9a-f-]{36}$/i.test(clean)) {
    throw new Error('Invalid host clip ID');
  }
  const filePath = resolve(HOST_CLIPS_DIR, `${clean}.mp4`);
  const info = await lstat(filePath);
  if (!info.isFile() || info.isSymbolicLink() || info.size === 0 || info.size > HOST_CLIP_MAX_BYTES) {
    throw new Error('Host clip not found');
  }
  return filePath;
}
