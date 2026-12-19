jest.mock('node:child_process', () => ({ execFile: jest.fn() }));
jest.mock('node:fs/promises', () => ({
  lstat: jest.fn(), mkdir: jest.fn(), mkdtemp: jest.fn(), readFile: jest.fn(), rm: jest.fn(), writeFile: jest.fn(),
}));

import { execFile } from 'node:child_process';
import { lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { assembleReel, formatHookTitle, remixRealVideo, ReelNarrationTooLongError, RemixInputError, resolveEditPlan } from './finish';

describe('remixRealVideo', () => {
  it.each([
    ['whip', ['smoothleft', 'smoothright', 'smoothup'], 0.26, 'whoosh'],
    ['zoom', ['zoomin'], 0.24, 'impact'],
    ['glitch', ['pixelize', 'hlslice', 'vuslice'], 0.22, 'impact'],
    ['clock', ['radial', 'circleopen'], 0.32, 'whoosh'],
    ['flash', ['fadeblack', 'fadegrays'], 0.22, 'impact'],
  ])('maps the %s preset to a bounded FFmpeg transition', (preset, transitions, xfadeDuration, accent) => {
    expect(resolveEditPlan({ transitionPreset: 'cinematic' }, preset)).toMatchObject({
      transitions, xfadeDuration, accent, punchIn: preset === 'zoom',
    });
  });

  it.each([
    ['opening_blur', "blend=all_expr='A+(B-A)*max(0,1-T/0.45)'"],
    ['cinema', 'vignette=angle=PI/10,eq=contrast=1.06:saturation=1.05'],
    ['rgb_glitch', "rgbashift=rh=4:bh=-4:edge=smear:enable='(gte(t,0.000)*lt(t,0.150))+(gte(t,7.310)*lt(t,7.460))'"],
    ['colors_off', '[v0][v1]xfade='],
    ['auto', 'vignette=angle=PI/10'],
    ['none', '[timedVideo]drawtext='],
  ])('builds the %s graph before the overlay', async (videoEffect, expected) => {
    await assembleReel({ clipNames: ['clip1.mp4', 'clip2.mp4'], videoEffect, editPlan: { videoEffect: 'cinema' }, watermarkHandle: '@tech_tunez' });
    const args = command.mock.calls.find(([bin, args]) => bin === 'ffmpeg' && args.includes('-filter_complex'))?.[1];
    const graph: string = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toContain(expected);
    expect(graph.indexOf(expected)).toBeLessThan(graph.indexOf("drawtext=text='@tech_tunez'") + 1);
    if (videoEffect === 'colors_off') {
      expect(graph).toContain(',hue=s=0[v0]');
      expect(graph).not.toContain(',hue=s=0[v1]');
    }
    if (videoEffect === 'none') expect(graph).not.toContain('vignette=');
  });

  it('uses the AI plan for Auto and adds a quiet join accent for a manual music-only reel', async () => {
    expect(resolveEditPlan({ transitionPreset: 'cinematic', pace: 'dramatic' }, 'auto')).toMatchObject({
      transitions: ['dissolve', 'smoothleft', 'fade'], xfadeDuration: 0.5,
    });
    await assembleReel({ clipNames: ['clip1.mp4', 'clip2.mp4'], transitionPreset: 'zoom' });
    const args = command.mock.calls.find(([bin, args]) => bin === 'ffmpeg' && args.includes('-filter_complex'))?.[1];
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toContain('xfade=transition=zoomin:duration=0.24');
    expect(graph).toContain('+0.045*max(0,1-t/0.24)');
    expect(graph).toMatch(/anoisesrc=.*volume=0.09,adelay=.*\[accent0\]/);
  });
  const command = execFile as unknown as jest.Mock;
  const scratch = '/tmp/fixture-remix';
  const stat = { isFile: () => true, isSymbolicLink: () => false, size: 256 };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(lstat).mockResolvedValue(stat as never);
    jest.mocked(mkdtemp).mockResolvedValue(scratch);
    jest.mocked(readFile).mockResolvedValue(Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nO‘zbekcha matn\n'));
    command.mockImplementation((bin, _args, _options, done) => {
      done(null, { stdout: bin === 'ffprobe' ? JSON.stringify({
        streams: [{ codec_type: 'video', width: 1280, height: 720, duration: '8' }, { codec_type: 'audio' }],
      }) : '' });
    });
  });

  it.each([
    { clipName: '../outside.mp4' },
    { clipName: 'clip.mp4', srtName: 'captions.srt:filter' },
    { clipName: 'clip.mp4', musicName: '../../music.mp3' },
    { clipName: 'clip.mp4', coldOpenStartSec: 0 },
    { clipName: 'clip.mp4', coldOpenStartSec: 0, coldOpenDurationSec: 1 },
    { clipName: 'clip.mp4', coldOpenStartSec: 0, coldOpenDurationSec: 5 },
    { clipName: 'clip.mp4', watermark: 'line 1\nline 2' },
  ])('rejects invalid input before invoking media tools (%#)', async input => {
    await expect(remixRealVideo(input)).rejects.toBeInstanceOf(RemixInputError);
    expect(command).not.toHaveBeenCalled();
  });

  it('rejects a Cold Open that ends beyond the source video', async () => {
    await expect(remixRealVideo({ clipName: 'clip.mp4', coldOpenStartSec: 7, coldOpenDurationSec: 2 }))
      .rejects.toBeInstanceOf(RemixInputError);
    expect(command.mock.calls.map(([bin]) => bin)).toEqual(['ffprobe']);
  });

  it('rejects an oversized video before probing', async () => {
    jest.mocked(lstat).mockResolvedValue({ ...stat, size: 513 * 1024 ** 2 } as never);
    await expect(remixRealVideo({ clipName: 'clip.mp4' })).rejects.toBeInstanceOf(RemixInputError);
    expect(command).not.toHaveBeenCalled();
  });

  it('constructs bounded FFmpeg arguments and never puts literal watermark text into the graph', async () => {
    const watermark = "@tech_tunez: 100% 'live' [x]";
    const result = await remixRealVideo({
      clipName: 'clip.mp4', srtName: 'captions.srt', musicName: 'music.mp3', layout: 'blur',
      coldOpenStartSec: 1.5, coldOpenDurationSec: 2.5, watermark,
    });
    const ffmpegCall = command.mock.calls.find(([bin]) => bin === 'ffmpeg') as [string, string[], { cwd: string }];
    expect(ffmpegCall).toBeDefined();
    const [binary, args, options] = ffmpegCall;
    expect(binary).toBe('ffmpeg');
    expect(args).toEqual(expect.arrayContaining(['-enable_drefs', '0', '-protocol_whitelist', 'file', '-vn', 'libx264', 'aac']));
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toContain('boxblur');
    expect(graph).toContain('subtitles=captions.srt');
    expect(graph).toContain('drawtext=textfile=watermark.txt:expansion=none');
    expect(graph).toContain('trim=start=1.5:duration=2.5');
    expect(graph).toContain('volume=0.14');
    expect(graph).not.toContain(watermark);
    expect(options.cwd).toBe(scratch);
    expect(writeFile).toHaveBeenCalledWith(scratch + '/watermark.txt', watermark, { mode: 0o600 });
    expect(result.durationSec).toBe(10.5);
    expect(rm).toHaveBeenCalledWith(scratch, { recursive: true, force: true });
  });

  it('uses a center crop for the default layout', async () => {
    await remixRealVideo({ clipName: 'clip.mp4' });
    const args = command.mock.calls[1][1] as string[];
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toContain('crop=1080:1920');
    expect(graph).not.toContain('boxblur');
  });

  it('accepts real 8.042667s Google Flow clips and MP3 music with embedded mjpeg cover art', async () => {
    command.mockImplementation((bin, args: string[], _options, done) => {
      if (bin === 'ffprobe' && args.includes('mp3')) {
        done(null, {
          stdout: JSON.stringify({
            streams: [
              { codec_type: 'audio', codec_name: 'mp3' },
              { codec_type: 'video', codec_name: 'mjpeg', disposition: { attached_pic: 1 } },
            ],
          }),
        });
        return;
      }
      if (bin === 'ffprobe') {
        done(null, {
          stdout: JSON.stringify({
            format: { duration: '8.302667' },
            streams: [
              { codec_type: 'video', width: 720, height: 1280, duration: '8.042667', disposition: { attached_pic: 0 } },
              { codec_type: 'audio', codec_name: 'aac' },
            ],
          }),
        });
        return;
      }
      done(null, { stdout: '' });
    });

    const result = await assembleReel({ clipNames: ['clip1.mp4', 'clip2.mp4'], musicName: 'deep_focus.mp3', watermarkHandle: '@tech_tunez' });
    // Two 7.803s clips overlap once by 0.45s.
    expect(result.durationSec).toBe(15.156);
    const ffmpegCall = command.mock.calls.find(([bin]) => bin === 'ffmpeg') as [string, string[]];
    expect(ffmpegCall).toBeDefined();
    const args = ffmpegCall[1];
    const loopIdx = args.indexOf('-stream_loop');
    expect(loopIdx).toBeGreaterThan(-1);
    expect(args.slice(loopIdx, loopIdx + 6)).toEqual(['-stream_loop', '-1', '-vn', '-protocol_whitelist', 'file', '-f']);
    expect(args).toEqual(expect.arrayContaining(['-color_primaries', 'bt709', '-color_range', 'tv']));
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toContain('trim=start=0.12');
    expect(args.filter((arg) => arg.endsWith('.mp4')).slice(0, -1).map((arg) => arg.split('/').at(-1)))
      .toEqual(['clip1.mp4', 'clip2.mp4']);
    expect(graph).toMatch(/^\[0:v:0\]trim=start=0.12/);
    expect(graph).not.toContain('[2:v:0]');
    expect(graph).toContain('force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv');
    expect(graph).toContain('setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv');
    expect(graph).toContain('xfade=transition=zoomin:duration=0.45');
    expect(graph).toContain('acrossfade=d=0.45:c1=qsin:c2=qsin');
    expect(graph).toContain('fade=t=out:st=14.706:d=0.45');
    expect(graph).toContain("drawtext=text='@tech_tunez':expansion=none:font='DejaVu Sans':fontsize=28:fontcolor=white@0.60");
  });

  it('applies dynamic AI editPlan preset and pace to FFmpeg transitions and fades', async () => {
    command.mockImplementation((bin, _args, _options, done) => {
      done(null, {
        stdout: bin === 'ffprobe' ? JSON.stringify({
          format: { duration: '8.0' },
          streams: [{ codec_type: 'video', width: 720, height: 1280, duration: '8.0' }],
        }) : '',
      });
    });
    const result = await assembleReel({
      clipNames: ['clip1.mp4', 'clip2.mp4'],
      editPlan: { transitionPreset: 'cinematic', pace: 'dramatic', musicMood: 'cinematic synthwave' },
    });
    expect(result.durationSec).toBe(15.02);
    const ffmpegCall = command.mock.calls.find(([bin]) => bin === 'ffmpeg') as [string, string[]];
    const graph = ffmpegCall[1][ffmpegCall[1].indexOf('-filter_complex') + 1];
    expect(graph).toContain('xfade=transition=dissolve:duration=0.5');
    expect(graph).toContain('fade=t=out:st=14.47:d=0.55');
    expect(graph).not.toContain('drawtext=text=');
  });

  it('accepts a custom staged voiceover MP3 for ducking and captions, and skips edge trim on clips under 4s', async () => {
    command.mockImplementation((bin, args: string[], _options, done) => {
      if (bin === 'ffprobe' && args.includes('mp3')) {
        done(null, { stdout: JSON.stringify({ streams: [{ codec_type: 'audio', codec_name: 'mp3' }] }) });
        return;
      }
      if (bin === 'ffprobe' && args.includes('format=duration')) {
        done(null, { stdout: '2.7\n' });
        return;
      }
      if (bin === 'ffprobe') {
        done(null, {
          stdout: JSON.stringify({
            format: { duration: '3.0' },
            streams: [{ codec_type: 'video', width: 720, height: 1280, duration: '3.0' }],
          }),
        });
        return;
      }
      done(null, { stdout: '' });
    });
    const stagedClip = 'c'.repeat(32);
    const stagedVoice = 'a'.repeat(32);
    const stagedMusic = 'b'.repeat(32);
    await expect(
      assembleReel({ clipNames: [stagedClip], voiceName: '../bad.mp3' }, true, false, true),
    ).rejects.toThrow(/Invalid staged media/);

    const result = await assembleReel(
      {
        clipNames: [stagedClip],
        voiceName: stagedVoice,
        musicName: stagedMusic,
        autoCaptions: true,
        captionText: 'Salom dunyo bugun yangi kun',
      },
      true,
      true,
      true,
    );
    expect(result.durationSec).toBe(3);
    const ffmpegCall = command.mock.calls.find(
      ([bin, callArgs]: [string, string[]]) => bin === 'ffmpeg' && callArgs.includes('-filter_complex'),
    ) as [string, string[]] | undefined;
    if (!ffmpegCall) throw new Error('Expected FFmpeg assembly call with -filter_complex');
    const args = ffmpegCall[1];
    expect(args).toContain(scratch + '/narration.wav');
    const preprocess = command.mock.calls.find(([bin, callArgs]) => bin === 'ffmpeg' && callArgs.includes('-af'));
    expect(preprocess?.[1].some((arg: string) => arg.endsWith(`/reel-staging/${stagedVoice}`))).toBe(true);
    expect(preprocess?.[1].join(' ')).toMatch(/silenceremove=.*stop_duration=0.35.*atempo=1.06/);
    const durationProbe = command.mock.calls.find(([bin, callArgs]) => bin === 'ffprobe' && callArgs.includes('format=duration'));
    expect(durationProbe?.[1].at(-1)).toBe(scratch + '/narration.wav');
    expect(command.mock.calls.indexOf(preprocess!)).toBeLessThan(command.mock.calls.indexOf(durationProbe!));
    const filterIdx = args.indexOf('-filter_complex');
    expect(filterIdx).toBeGreaterThan(-1);
    const graph = args[filterIdx + 1];
    expect(graph).toContain('[0:v:0]trim=start=0,');
    expect(graph).toContain('ass=captions.ass');
    expect(graph).toContain('[musicRaw][voiceSc]sidechaincompress=');
    // Native Flow clip audio must be muted completely when a voiceover track is present.
    expect(graph).not.toContain('[0:a:0]');
    expect(graph).not.toContain('[ambient]');
    expect(graph).not.toContain('[bed]');
    expect(graph).toContain('[voice][music]amix=inputs=2');
    // Clean script text must be written to captions.ass (never garbled Whisper SRT text).
    const assWrite = jest.mocked(writeFile).mock.calls.find(([target]) => String(target).endsWith('/captions.ass'));
    expect(assWrite).toBeDefined();
    expect(String(assWrite?.[1])).toContain('Salom');
    expect(String(assWrite?.[1])).toContain('0:00:02.70');
    expect(String(assWrite?.[1])).not.toContain('O‘zbekcha matn');
  });

  it('strips emojis, control chars, CR/LF, NBSP, and zero-width chars from hookTitle to avoid tofu boxes', () => {
    expect(formatHookTitle('🔥 Diqqat!\r\nBu\u200B xato\uFE0F 🇺🇿 .env\x07 kaliti')).toBe(
      'Diqqat! Bu xato .env kaliti',
    );
    expect(formatHookTitle('Onangizning ovozi. Onangiz\u00A0emas.\r\n')).toBe(
      'Onangizning ovozi. Onangiz emas.',
    );
    expect(formatHookTitle('🔥🔥\u200B\r\n')).toBeUndefined();
    expect(formatHookTitle('O\u02BBzbek g\u02BCoyasi')).toBe("O'zbek g'oyasi");
  });

  it.each([
    { voiceDuration: 16.5, renderDuration: 17 },
    { voiceDuration: 18, renderDuration: 18.084 },
    { voiceDuration: 25, renderDuration: undefined },
  ])('fits processed narration of $voiceDuration seconds only within the stretch limit', async ({
    voiceDuration, renderDuration,
  }) => {
    command.mockImplementation((bin, args: string[], _options, done) => {
      if (bin === 'ffprobe' && args.includes('mp3')) {
        done(null, { stdout: JSON.stringify({ streams: [{ codec_type: 'audio', codec_name: 'mp3' }] }) });
        return;
      }
      if (bin === 'ffprobe' && args.includes('format=duration')) {
        done(null, { stdout: String(voiceDuration) });
        return;
      }
      if (bin === 'ffprobe') {
        done(null, {
          stdout: JSON.stringify({
            format: { duration: '8.0' },
            streams: [{ codec_type: 'video', width: 720, height: 1280, duration: '8.0' }],
          }),
        });
        return;
      }
      done(null, { stdout: '' });
    });
    const voiceId = '22222222-2222-4222-8222-222222222222.mp3';
    const render = assembleReel({
      clipNames: ['clip1.mp4', 'clip2.mp4'],
      voiceName: voiceId,
      autoCaptions: false,
    });
    if (renderDuration === undefined) {
      await expect(render).rejects.toBeInstanceOf(ReelNarrationTooLongError);
      expect(rm).toHaveBeenCalledWith(scratch, { recursive: true, force: true });
      expect(command.mock.calls.some(([, args]) => args.includes('-filter_complex'))).toBe(false);
      return;
    }
    expect((await render).durationSec).toBe(renderDuration);
    const ffmpegCall = command.mock.calls.find(
      ([bin, callArgs]: [string, string[]]) => bin === 'ffmpeg' && callArgs.includes('-filter_complex'),
    ) as [string, string[]];
    const graph = ffmpegCall[1][ffmpegCall[1].indexOf('-filter_complex') + 1];
    const stretch = Math.min(1.2, (voiceDuration + 0.5) / 15.07);
    expect(graph).toContain('[v0][v1]xfade=');
    expect(graph).toContain(`[vconcat]settb=AVTB,setpts=${stretch}*(PTS-STARTPTS),fps=30`);
    expect(graph).not.toContain('tpad');
    expect(ffmpegCall[1][ffmpegCall[1].lastIndexOf('-t') + 1]).toBe(String(renderDuration));
  });

  it('renders sanitized calloutBadges at clip windows without overlapping hookTitle', async () => {
    command.mockImplementation((bin, _args, _options, done) => {
      done(null, {
        stdout: bin === 'ffprobe' ? JSON.stringify({
          format: { duration: '8.0' },
          streams: [{ codec_type: 'video', width: 720, height: 1280, duration: '8.0' }],
        }) : '',
      });
    });
    await assembleReel({
      clipNames: ['clip1.mp4', 'clip2.mp4'],
      hookTitle: 'Diqqat!',
      calloutBadges: ['1. .env API key 🔥', '2. Ғайриоддий парол'],
      watermarkHandle: '@tech_tunez',
    });
    const ffmpegCall = command.mock.calls.find(
      ([bin, callArgs]: [string, string[]]) => bin === 'ffmpeg' && callArgs.includes('-filter_complex'),
    ) as [string, string[]];
    const graph = ffmpegCall[1][ffmpegCall[1].indexOf('-filter_complex') + 1];
    expect(graph).toContain('drawtext=textfile=badge-0.txt:expansion=none');
    expect(graph).toContain('between(t,2.55,6.35)');
    expect(graph).toContain('drawtext=textfile=badge-1.txt:expansion=none');
    expect(graph).toContain('between(t,7.46,11.26)');
    expect(graph).toContain("drawtext=text='@tech_tunez':expansion=none");
    expect(writeFile).toHaveBeenCalledWith(scratch + '/badge-0.txt', '1. .env API key', { mode: 0o600 });
    expect(writeFile).toHaveBeenCalledWith(scratch + '/badge-1.txt', "2. G'ayrioddiy parol", { mode: 0o600 });
    expect(rm).toHaveBeenCalledWith(scratch, { recursive: true, force: true });
  });

  it('ducks music under voiceover using sidechaincompress when both voice and music are supplied', async () => {
    command.mockImplementation((bin, args: string[], _options, done) => {
      if (bin === 'ffprobe' && args.includes('mp3')) {
        done(null, { stdout: JSON.stringify({ streams: [{ codec_type: 'audio', codec_name: 'mp3' }] }) });
        return;
      }
      if (bin === 'ffprobe' && args.includes('format=duration')) {
        done(null, { stdout: '7.0\n' });
        return;
      }
      if (bin === 'ffprobe') {
        done(null, {
          stdout: JSON.stringify({
            format: { duration: '8.0' },
            streams: [{ codec_type: 'video', width: 720, height: 1280, duration: '8.0' }],
          }),
        });
        return;
      }
      done(null, { stdout: '' });
    });
    const voiceId = '11111111-1111-4111-8111-111111111111.mp3';
    await assembleReel({
      clipNames: ['clip1.mp4'],
      voiceName: voiceId,
      musicName: 'beat.mp3',
      autoCaptions: false,
    });
    const ffmpegCall = command.mock.calls.find(
      ([bin, args]) => bin === 'ffmpeg' && args.includes('-filter_complex'),
    ) as [string, string[]];
    const graph = ffmpegCall[1][ffmpegCall[1].indexOf('-filter_complex') + 1];
    expect(graph).toContain('asplit=2[voice][voiceSc]');
    expect(graph).toContain('[musicRaw][voiceSc]sidechaincompress=');
  });

  it('renders optional hookTitle via drawtext textfile for the first 2.5 seconds and cleans up temp dir', async () => {
    command.mockImplementation((bin, _args, _options, done) => {
      done(null, {
        stdout: bin === 'ffprobe' ? JSON.stringify({
          format: { duration: '8.042667' },
          streams: [{ codec_type: 'video', width: 720, height: 1280, duration: '8.042667' }],
        }) : '',
      });
    });
    const hook = "2027-yilda bu kasb o'zgaradi: tayyor misiz?";
    await assembleReel({ clipNames: ['clip1.mp4'], hookTitle: hook });
    const ffmpegCall = command.mock.calls.find(([bin]) => bin === 'ffmpeg') as [string, string[], { cwd?: string }];
    const graph = ffmpegCall[1][ffmpegCall[1].indexOf('-filter_complex') + 1];
    expect(graph).toContain("drawtext=textfile=hook.txt:expansion=none:font='DejaVu Sans Bold'");
    expect(graph).toContain("between(t,0,2.5)");
    expect(graph).not.toContain('2027-yilda');
    expect(writeFile).toHaveBeenCalledWith(scratch + '/hook.txt', expect.stringContaining('2027-yilda'), { mode: 0o600 });
    expect(rm).toHaveBeenCalledWith(scratch, { recursive: true, force: true });
  });

  it('rejects clips outside 2–15s and MP3 files without an audio stream', async () => {
    command.mockImplementation((bin, _args, _options, done) => {
      done(null, {
        stdout: bin === 'ffprobe' ? JSON.stringify({
          format: { duration: '1.2' },
          streams: [{ codec_type: 'video', width: 720, height: 1280, duration: '1.2' }],
        }) : '',
      });
    });
    await expect(assembleReel({ clipNames: ['short.mp4'] })).rejects.toThrow(/between 2 and 15 seconds/);

    command.mockImplementation((bin, args: string[], _options, done) => {
      if (bin === 'ffprobe' && args.includes('mp3')) {
        done(null, { stdout: JSON.stringify({ streams: [{ codec_type: 'video', codec_name: 'mjpeg' }] }) });
        return;
      }
      done(null, {
        stdout: bin === 'ffprobe' ? JSON.stringify({
          format: { duration: '8.042667' },
          streams: [{ codec_type: 'video', width: 720, height: 1280, duration: '8.042667' }],
        }) : '',
      });
    });
    await expect(assembleReel({ clipNames: ['clip1.mp4'], musicName: 'cover_only.mp3' })).rejects.toThrow(/no valid audio stream/);
  });
});
