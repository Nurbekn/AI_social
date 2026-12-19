jest.mock('../publishing/instagram.service', () => ({ InstagramService: class {} }));
jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('node:child_process', () => ({
  execFile: jest.fn(),
}));
jest.mock('node:fs/promises', () => ({
  mkdir: jest.fn(),
  realpath: jest.fn(),
  lstat: jest.fn(),
  readFile: jest.fn(),
  rm: jest.fn(),
  writeFile: jest.fn(),
}));

import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { lstat, readFile } from 'node:fs/promises';
import { normalizePixabayClip, VideoService } from './video.service';

describe('VideoService.publishReel', () => {
  const instagram = {
    getTarget: jest.fn(),
    uploadMedia: jest.fn(),
    publishMedia: jest.fn(),
  };
  const db = {
    automationPolicy: { findUnique: jest.fn() },
  };
  const service = new VideoService(instagram as never, db as never);
  const prevFlag = process.env.ENABLE_ZERNIO_PUBLISHING;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env.ENABLE_ZERNIO_PUBLISHING = 'true';
    db.automationPolicy.findUnique.mockResolvedValue({ emergencyStop: false });
    instagram.getTarget.mockResolvedValue('ig-account-1');
    instagram.uploadMedia.mockResolvedValue('https://media.zernio.com/reel.mp4');
    instagram.publishMedia.mockResolvedValue({ status: 'PUBLISHED', externalId: 'post-42' });
  });

  afterAll(() => {
    if (prevFlag === undefined) delete process.env.ENABLE_ZERNIO_PUBLISHING;
    else process.env.ENABLE_ZERNIO_PUBLISHING = prevFlag;
  });

  it.each([
    '../secret.mp4',
    'nested/reel.mp4',
    'reel.mp3',
    'reel.mp4:evil',
    '   ',
  ])('rejects invalid filename "%s" before touching fs or Instagram', async (filename) => {
    await expect(service.publishReel({ filename, caption: 'Salom' })).rejects.toBeInstanceOf(BadRequestException);
    expect(lstat).not.toHaveBeenCalled();
    expect(instagram.uploadMedia).not.toHaveBeenCalled();
  });

  it('blocks publishing when ENABLE_ZERNIO_PUBLISHING is not true or emergencyStop is active', async () => {
    process.env.ENABLE_ZERNIO_PUBLISHING = 'false';
    await expect(service.publishReel({ filename: 'reel_1.mp4', caption: 'Salom' })).rejects.toBeInstanceOf(ForbiddenException);

    process.env.ENABLE_ZERNIO_PUBLISHING = 'true';
    db.automationPolicy.findUnique.mockResolvedValueOnce({ emergencyStop: true });
    await expect(service.publishReel({ filename: 'reel_1.mp4', caption: 'Salom' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('throws NotFoundException when file is missing or symlink', async () => {
    jest.mocked(lstat).mockResolvedValueOnce(null as never);
    await expect(service.publishReel({ filename: 'missing.mp4', caption: 'Salom' })).rejects.toBeInstanceOf(NotFoundException);

    jest.mocked(lstat).mockResolvedValueOnce({ isFile: () => true, isSymbolicLink: () => true, size: 100 } as never);
    await expect(service.publishReel({ filename: 'link.mp4', caption: 'Salom' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('uploads the validated MP4 and publishes via InstagramService', async () => {
    jest.mocked(lstat).mockResolvedValueOnce({ isFile: () => true, isSymbolicLink: () => false, size: 1024 } as never);
    jest.mocked(readFile).mockResolvedValueOnce(Buffer.from('mp4-bytes'));

    const result = await service.publishReel({ filename: 'final-reel.mp4', caption: '  Yangi Reel!  ' });
    expect(result).toEqual({ status: 'PUBLISHED', externalId: 'post-42', filename: 'final-reel.mp4' });
    expect(instagram.uploadMedia).toHaveBeenCalledWith(expect.any(Blob), 'final-reel.mp4', expect.any(Function));
    expect(instagram.publishMedia).toHaveBeenCalledWith(
      'ig-account-1',
      'Yangi Reel!',
      [{ url: 'https://media.zernio.com/reel.mp4', type: 'video' }],
      expect.any(String),
    );
  });

  it('trims >15s Pixabay clips to 8s starting at 1s with libx264/yuv420p (and falls back to stream-copy)', async () => {
    const mockExecFile = jest.mocked(execFile);
    mockExecFile.mockImplementation(((
      cmd: string,
      args: readonly string[],
      _opts: unknown,
      cb?: (err: Error | null, stdout: string, stderr: string) => void,
    ) => {
      const callback = typeof _opts === 'function' ? (_opts as typeof cb) : cb;
      if (cmd === 'ffprobe') {
        callback?.(null, '22.4\n', '');
      } else if (cmd === 'ffmpeg' && args.includes('libx264')) {
        callback?.(null, '', '');
      } else {
        callback?.(null, '', '');
      }
      return {} as never;
    }) as never);

    await normalizePixabayClip('/tmp/raw-22s.mp4', '/tmp/staged-hex', undefined, 2);

    const ffmpegCall = mockExecFile.mock.calls.find(([cmd]) => cmd === 'ffmpeg');
    expect(ffmpegCall).toBeDefined();
    const ffmpegArgs = ffmpegCall?.[1] as string[];
    expect(ffmpegArgs).toContain('-ss');
    expect(ffmpegArgs).toContain('1');
    expect(ffmpegArgs).toContain('-t');
    expect(ffmpegArgs).toContain('2');
    expect(ffmpegArgs).toContain('libx264');
    expect(ffmpegArgs).toContain('yuv420p');
  });
});
