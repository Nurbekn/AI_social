import { createHmac, timingSafeEqual } from 'node:crypto';

export const mediaLifetime = 15 * 60;
export const mediaCookie = 'studio_media';

export function signMediaAccess(secret: Buffer, id: string, expires: number) {
  return createHmac('sha256', secret)
    .update(`studio-media:${id}:${expires}`)
    .digest('hex');
}

export function checkMediaAccess(secret: Buffer, path: string, cookie: string) {
  const scope =
    /^\/api\/studio\/projects\/([a-f0-9-]{36})\/(?:source|renders\/[a-f0-9-]{36}\/(?:video\.mp4|thumbnail\.png|slide-[1-6]\.png|slides\.tar))$/i.exec(
      path,
    );
  if (!scope) return false;
  const values = cookie.split(';').map((value) => value.trim());
  for (const value of values) {
    const match = /^studio_media=(\d{10})\.([a-f0-9]{64})$/.exec(value);
    if (!match) continue;
    const expires = Number(match[1]);
    if (expires <= Math.floor(Date.now() / 1000)) continue;
    const signature = signMediaAccess(secret, scope[1], expires);
    if (
      timingSafeEqual(
        Buffer.from(signature, 'hex'),
        Buffer.from(match[2], 'hex'),
      )
    )
      return true;
  }
  return false;
}
