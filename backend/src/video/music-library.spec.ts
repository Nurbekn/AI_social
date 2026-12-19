jest.mock('node:fs/promises', () => ({
  link: jest.fn(), lstat: jest.fn(), mkdir: jest.fn(), readdir: jest.fn(),
}));

import { link, lstat, mkdir, readdir } from 'node:fs/promises';
import { isMusicUploadName, listMusicTracks, musicLibraryPath, saveMusicTrack } from './music-library';

const id = '11111111-1111-4111-8111-111111111111';
const libraryFile = `${id}--Drift Phonk.mp3`;
const directory = { isDirectory: () => true, isSymbolicLink: () => false };
const file = { isFile: () => true, isSymbolicLink: () => false, size: 1024 };

describe('local music library', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(lstat).mockResolvedValue(directory as never);
  });

  it.each(['../beat.mp3', 'dir\\beat.mp3', '.beat.mp3', 'beat.wav', 'beat.mp3.exe', 'song\n.mp3', 'a'.repeat(81) + '.mp3'])(
    'rejects invalid upload name %j',
    async (name) => {
      expect(isMusicUploadName(name)).toBe(false);
      await expect(saveMusicTrack('/staged', name)).rejects.toThrow(/filename/);
      expect(link).not.toHaveBeenCalled();
    },
  );

  it('lists only regular, library-named MP3 tracks', async () => {
    jest.mocked(readdir).mockResolvedValue([
      { name: libraryFile, isFile: () => true },
      { name: `${id}--Fake.mp3`, isFile: () => false },
      { name: `${id}--Readme.txt`, isFile: () => true },
      { name: 'plain.mp3', isFile: () => true },
    ] as never);
    await expect(listMusicTracks()).resolves.toEqual([{ filename: libraryFile, title: 'Drift Phonk' }]);
  });

  it('reads an empty library before the first upload', async () => {
    jest.mocked(lstat).mockRejectedValue(Object.assign(new Error(), { code: 'ENOENT' }));
    await expect(listMusicTracks()).resolves.toEqual([]);
  });

  it('validates path lookup before filesystem access and refuses symlinks', async () => {
    await expect(musicLibraryPath(`${id}--../Drift Phonk.mp3`)).rejects.toThrow(/filename/);
    expect(lstat).not.toHaveBeenCalled();
    jest.mocked(lstat).mockResolvedValueOnce(directory as never)
      .mockResolvedValueOnce({ ...file, isSymbolicLink: () => true } as never)
      .mockResolvedValueOnce(directory as never).mockResolvedValueOnce(file as never);
    await expect(musicLibraryPath(libraryFile)).rejects.toThrow(/track/);
    await expect(musicLibraryPath(libraryFile)).resolves.toMatch(/music-library\/.*Drift Phonk\.mp3$/);
  });

  it('uses unique destinations and keeps the submitted title', async () => {
    const first = await saveMusicTrack('/staged', 'Bass Drop.MP3');
    const second = await saveMusicTrack('/staged', 'Bass Drop.MP3');
    expect(first.title).toBe('Bass Drop');
    expect(first.filename).not.toBe(second.filename);
    expect(mkdir).toHaveBeenCalledWith(expect.stringContaining('data/music-library'), { recursive: true, mode: 0o700 });
    expect(link).toHaveBeenCalledWith('/staged', expect.stringContaining(first.filename));
  });
});
