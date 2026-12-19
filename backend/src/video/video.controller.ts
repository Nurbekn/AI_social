import { isVideoEffect } from './video-effects';
import type { ReelEditPlanInput } from './finish';
import {
  BadRequestException, Body, Controller, Delete, Get, NotFoundException, Optional, Param, Patch, Post, Query, Res,
  UploadedFile, UploadedFiles, UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { lstat, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { VideoService } from './video.service';
import { FlowPromptsDto, MusicDto, PublishReelDto, RemixVideoDto, RenderClipDto, VoiceoverDto } from './video.dto';
import { FlowPromptsService } from './flow-prompts';
import { ElevenLabsService } from './elevenlabs.service';
import { InstagramDailyService } from './instagram-daily.service';
import { generateReelCover, reelCoverPath, replaceReelCover, isReelTransitionPreset, probeReelAudio, reelDownloadPath, reelUploadRoot } from './finish';
import { isMusicUploadName, listMusicTracks, MUSIC_LIBRARY_MAX_BYTES, musicLibraryPath, saveMusicTrack } from './music-library';
import {
  deleteHostClip,
  HOST_CLIP_MAX_BYTES,
  hostClipPath,
  isHostClipRole,
  isHostClipStylize,
  isHostClipUploadName,
  listHostClips,
  saveHostClip,
  updateHostClipStylize,
} from './host-clip-library';

type StagedFile = { filename: string; path: string; originalname: string; size: number };
type StagedFiles = { clips?: StagedFile[]; music?: StagedFile[]; voice?: StagedFile[] };
type RemixFiles = { clip?: StagedFile[]; subtitles?: StagedFile[]; music?: StagedFile[] };

function reelLanguage(value: unknown): 'uz' | 'en' {
  if (value === undefined || value === 'uz') return 'uz';
  if (value === 'en') return 'en';
  throw new BadRequestException('Reel tili uz yoki en bo‘lishi kerak.');
}

function reelCoverPathForRequest(filename: string) {
  try {
    return reelCoverPath(filename);
  } catch {
    throw new NotFoundException('Reel muqovasi topilmadi.');
  }
}

@Controller('video')
export class VideoController {
  constructor(
    private readonly video: VideoService,
    private readonly flow: FlowPromptsService,
    private readonly elevenLabs: ElevenLabsService,
    @Optional() private readonly instagramDaily?: InstagramDailyService,
  ) {}

  @Post('render') render(@Body() dto: RenderClipDto) {
    return this.video.render(dto);
  }

  @Post('flow-prompts') flowPrompts(@Body() dto: FlowPromptsDto) {
    return this.flow.create(dto);
  }

  @Get('daily-reel-idea') dailyReelIdea(
    @Query('refresh') refresh?: string,
    @Query('language') language?: string,
    @Query('editMode') editMode?: string,
  ) {
    const mode =
      editMode === 'pro_edit' || editMode === 'voiceover' ? editMode : 'informative_en';
    return this.flow.dailyIdea({
      force: refresh === '1' || refresh === 'true',
      language: reelLanguage(language),
      editMode: mode,
    });
  }

  @Get('voiceover/status') voiceoverStatus(@Query('language') language?: string) {
    return { available: this.elevenLabs.available(), defaultVoiceId: reelLanguage(language) === 'uz' ? this.elevenLabs.defaultVoiceId() : null };
  }

  @Get('voiceover/voices') voiceoverVoices(@Query('language') language?: string) {
    return this.elevenLabs.listVoices(reelLanguage(language));
  }

  @Get('voices/:voiceId/preview')
  async voicePreview(@Param('voiceId') voiceId: string, @Res() response: Response) {
    const mp3 = await this.elevenLabs.fetchVoicePreview(voiceId);
    response.setHeader('Cache-Control', 'private, max-age=3600');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.type('audio/mpeg').send(mp3);
  }

  @Post('voiceover') voiceover(@Body() dto: VoiceoverDto) {
    return this.elevenLabs.generate(dto.text, dto.voiceId, dto.language);
  }

  @Post('music') music(@Body() dto: MusicDto) {
    return this.elevenLabs.generateMusic(dto);
  }

  @Get('music/library') musicLibrary() {
    return listMusicTracks();
  }

  @Post('music/library')
  @UseInterceptors(FileInterceptor('music', {
    dest: reelUploadRoot,
    limits: { files: 1, fileSize: MUSIC_LIBRARY_MAX_BYTES, fields: 0 },
  }))
  async uploadMusic(@UploadedFile() file?: StagedFile) {
    if (!file) throw new BadRequestException('MP3 musiqa faylini tanlang.');
    try {
      if (!isMusicUploadName(file.originalname)) throw new BadRequestException('Yaroqli MP3 fayl nomini kiriting.');
      await probeReelAudio(file.path, MUSIC_LIBRARY_MAX_BYTES, true).catch(() => {
        throw new BadRequestException('Yaroqli MP3 musiqa faylini tanlang.');
      });
      return await saveMusicTrack(file.path, file.originalname);
    } finally {
      await rm(file.path, { force: true });
    }
  }

  @Get('music/library/:file')
  async previewMusic(@Param('file') filename: string, @Res() response: Response) {
    const path = await musicLibraryPath(filename).catch(() => {
      throw new NotFoundException('Musiqa fayli topilmadi.');
    });
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.type('audio/mpeg').sendFile(filename, { root: dirname(path) });
  }

  @Get('host-clips')
  hostClips() {
    return listHostClips();
  }

  @Post('host-clips')
  @UseInterceptors(FileInterceptor('clip', {
    dest: reelUploadRoot,
    limits: { files: 1, fileSize: HOST_CLIP_MAX_BYTES, fields: 4 },
  }))
  async uploadHostClip(
    @UploadedFile() file?: StagedFile,
    @Body() body: { stylize?: string; role?: string } = {},
  ) {
    if (!file) throw new BadRequestException('MP4 boshlovchi videosini tanlang.');
    try {
      if (!isHostClipUploadName(file.originalname)) {
        throw new BadRequestException('Faqat .mp4 formatdagi video qabul qilinadi.');
      }
      const stylize = isHostClipStylize(body?.stylize) ? body.stylize : undefined;
      const role = isHostClipRole(body?.role) ? body.role : 'both';
      return await saveHostClip(file.path, file.originalname, stylize, role);
    } finally {
      await rm(file.path, { force: true });
    }
  }

  @Patch('host-clips/stylize')
  setHostClipStylize(@Body() body: { stylize?: string } = {}) {
    if (!isHostClipStylize(body?.stylize)) {
      throw new BadRequestException('Stylize qiymati none, dark_noir yoki cyber_dark bo‘lishi kerak.');
    }
    return updateHostClipStylize(body.stylize);
  }

  @Get('host-clips/:id/preview')
  async previewHostClip(@Param('id') id: string, @Res() response: Response) {
    const path = await hostClipPath(id).catch(() => {
      throw new NotFoundException('Boshlovchi videosi topilmadi.');
    });
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.type('video/mp4').sendFile(path);
  }

  @Delete('host-clips/:id')
  removeHostClip(@Param('id') id: string) {
    return deleteHostClip(id).catch(() => {
      throw new NotFoundException('Boshlovchi videosi topilmadi.');
    });
  }

  @Post(['assemble', 'reels/assemble'])
  @UseInterceptors(FileFieldsInterceptor([
    { name: 'clips', maxCount: 8 },
    { name: 'music', maxCount: 1 },
    { name: 'voice', maxCount: 1 },
  ], {
    dest: reelUploadRoot,
    limits: { files: 10, fileSize: 30 * 1024 ** 2, fields: 12, fieldSize: 2500 },
  }))
  async assemble(@Body() body: Record<string, unknown>, @UploadedFiles() media?: StagedFiles) {
    const uploads = [...(media?.clips ?? []), ...(media?.music ?? []), ...(media?.voice ?? [])];
    try {
      if (uploads.length) {
        if (!media?.clips?.length || body.clipNames !== undefined ||
          (media.music?.length && body.musicName !== undefined) ||
          (media.voice?.length && body.voiceName !== undefined) ||
          media.clips.some((file) => !/\.mp4$/i.test(file.originalname)) ||
          media.music?.some((file) => !/\.mp3$/i.test(file.originalname) || file.size > 10 * 1024 ** 2) ||
          media.voice?.some((file) => !/\.mp3$/i.test(file.originalname) || file.size > 10 * 1024 ** 2))
          throw new BadRequestException('MP4 kliplar va ixtiyoriy MP3 ovoz/musiqa yuboring.');
      }
      const clipNames: unknown = uploads.length ? media?.clips?.map(({ filename }) => filename) : body.clipNames;
      if (!Array.isArray(clipNames) || !clipNames.every((name): name is string => typeof name === 'string') ||
        (body.voiceName !== undefined && typeof body.voiceName !== 'string') ||
        (body.musicName !== undefined && typeof body.musicName !== 'string') ||
        (body.musicLibraryName !== undefined && (typeof body.musicLibraryName !== 'string' || Boolean(body.musicName || media?.music?.length))) ||
        (body.videoEffect !== undefined && body.videoEffect !== 'auto' && !isVideoEffect(body.videoEffect)) ||
        (body.transitionPreset !== undefined && !isReelTransitionPreset(body.transitionPreset)) ||
        (body.hookTitle !== undefined && typeof body.hookTitle !== 'string') ||
        (body.captionText !== undefined && typeof body.captionText !== 'string'))
        throw new BadRequestException('Klip va audio fayl nomlarini tekshiring.');
      const autoCaptions =
        body.autoCaptions === undefined
          ? undefined
          : body.autoCaptions === true || body.autoCaptions === 'true' || body.autoCaptions === '1';
      let editPlan: ReelEditPlanInput | undefined;
      if (typeof body.editPlan === 'string' && body.editPlan.trim()) {
        try {
          const parsed = JSON.parse(body.editPlan) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            editPlan = parsed as ReelEditPlanInput;
          }
        } catch {
          // Ignore malformed editPlan and fall back to safe assembler defaults.
        }
      } else if (body.editPlan && typeof body.editPlan === 'object' && !Array.isArray(body.editPlan)) {
        editPlan = body.editPlan as ReelEditPlanInput;
      }
      let calloutBadges: string[] | undefined;
      if (typeof body.calloutBadges === 'string' && body.calloutBadges.trim()) {
        try {
          const parsed = JSON.parse(body.calloutBadges) as unknown;
          if (Array.isArray(parsed)) {
            calloutBadges = parsed.filter((item): item is string => typeof item === 'string').slice(0, 8);
          }
        } catch {
          // Ignore malformed calloutBadges.
        }
      } else if (Array.isArray(body.calloutBadges)) {
        calloutBadges = body.calloutBadges.filter((item): item is string => typeof item === 'string').slice(0, 8);
      }
      const reel = await this.video.assemble({
        clipNames,
        language: reelLanguage(body.language),
        voiceName: media?.voice?.[0]?.filename ?? body.voiceName,
        musicName: media?.music?.[0]?.filename ?? body.musicName,
        musicLibraryName: body.musicLibraryName,
        transitionPreset: body.transitionPreset,
        videoEffect: body.videoEffect,
        hookTitle: body.hookTitle,
        autoCaptions,
        captionText: body.captionText,
        editPlan,
        calloutBadges,
      }, uploads.length > 0, Boolean(media?.music?.length), Boolean(media?.voice?.length));
      const coverReady = await generateReelCover(reel.filename, reel.durationSec, body.hookTitle)
        .then(() => true, () => false);
      return { ...reel, coverReady };
    } finally {
      await Promise.all(uploads.map(({ path }) => rm(path, { force: true })));
    }
  }

  @Post('remix')
  @UseInterceptors(FileFieldsInterceptor([
    { name: 'clip', maxCount: 1 }, { name: 'subtitles', maxCount: 1 }, { name: 'music', maxCount: 1 },
  ], {
    dest: reelUploadRoot,
    limits: { files: 3, fileSize: 512 * 1024 ** 2, fields: 7, fieldSize: 256 },
  }))
  async remix(@Body() body: Record<string, unknown>, @UploadedFiles() media?: RemixFiles) {
    const clip = media?.clip?.[0];
    const subtitles = media?.subtitles?.[0];
    const music = media?.music?.[0];
    try {
      const dto = plainToInstance(RemixVideoDto, body ?? {});
      if ((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).length ||
        (clip && (dto.clipName || !/\.mp4$/i.test(clip.originalname))) ||
        (subtitles && (dto.srtName || !/\.srt$/i.test(subtitles.originalname) || subtitles.size > 256 * 1024)) ||
        (music && (dto.musicName || !/\.mp3$/i.test(music.originalname) || music.size > 30 * 1024 ** 2))) {
        throw new BadRequestException('MP4, SRT yoki MP3 fayl va montaj sozlamalarini tekshiring.');
      }
      const clipName = clip?.filename ?? dto.clipName;
      if (!clipName) throw new BadRequestException('MP4 video tanlang.');
      return await this.video.remix({
        ...dto, clipName, srtName: subtitles?.filename ?? dto.srtName, musicName: music?.filename ?? dto.musicName,
      }, { clip: Boolean(clip), srt: Boolean(subtitles), music: Boolean(music) });
    } finally {
      await Promise.all([clip, subtitles, music].map((item) => item && rm(item.path, { force: true })));
    }
  }

  @Post('reels/auto-pixabay')
  autoPixabayReel(
    @Body()
    body: {
      brandId?: string;
      topic?: string;
      language?: 'en' | 'uz';
      editMode?: 'informative_en' | 'pro_edit' | 'voiceover';
      voiceId?: string;
      transitionPreset?: string;
      videoEffect?: string;
    } = {},
  ) {
    if (
      (body?.transitionPreset !== undefined && !isReelTransitionPreset(body.transitionPreset)) ||
      (body?.videoEffect !== undefined && body.videoEffect !== 'auto' && !isVideoEffect(body.videoEffect))
    ) {
      throw new BadRequestException('Transition yoki video effekti noto‘g‘ri.');
    }
    const rawVoiceId = typeof body?.voiceId === 'string' ? body.voiceId.trim() : '';
    if (rawVoiceId && !/^[a-zA-Z0-9_-]{1,80}$/.test(rawVoiceId)) {
      throw new BadRequestException('Ovoz identifikatori noto‘g‘ri.');
    }
    const editMode =
      body?.editMode === 'pro_edit' || body?.editMode === 'voiceover'
        ? body.editMode
        : 'informative_en';
    return this.video.autoAssembleFromPixabay({
      brandId: typeof body?.brandId === 'string' ? body.brandId.trim() || undefined : undefined,
      topic: typeof body?.topic === 'string' ? body.topic.trim() || undefined : undefined,
      language: body?.language === 'uz' ? 'uz' : 'en',
      editMode,
      voiceId: rawVoiceId || undefined,
      transitionPreset: body?.transitionPreset,
      videoEffect: body?.videoEffect,
    });
  }

  @Get('reels/daily-status') dailyStatus() {
    return this.instagramDaily?.getStatus() ?? null;
  }

  @Patch('reels/daily-settings')
  updateDailySettings(
    @Body()
    body: {
      autoPublishPixabayReel?: boolean;
      autoReelLanguage?: 'en' | 'uz';
      autoReelEditMode?: 'informative_en' | 'pro_edit' | 'voiceover';
      autoReelVoiceId?: string;
    } = {},
  ) {
    if (!this.instagramDaily) {
      throw new NotFoundException('Instagram kunlik rejasi mavjud emas.');
    }
    if (
      typeof body?.autoReelVoiceId === 'string' &&
      body.autoReelVoiceId.trim() &&
      !/^[a-zA-Z0-9_-]{1,80}$/.test(body.autoReelVoiceId.trim())
    ) {
      throw new BadRequestException('Ovoz identifikatori noto‘g‘ri.');
    }
    return this.instagramDaily.updateAutoReelSettings({
      ...(typeof body?.autoPublishPixabayReel === 'boolean'
        ? { autoPublishPixabayReel: body.autoPublishPixabayReel }
        : {}),
      ...(body?.autoReelLanguage === 'en' || body?.autoReelLanguage === 'uz'
        ? { autoReelLanguage: body.autoReelLanguage }
        : {}),
      ...(body?.autoReelEditMode === 'informative_en' ||
      body?.autoReelEditMode === 'pro_edit' ||
      body?.autoReelEditMode === 'voiceover'
        ? { autoReelEditMode: body.autoReelEditMode }
        : {}),
      ...(typeof body?.autoReelVoiceId === 'string'
        ? { autoReelVoiceId: body.autoReelVoiceId.trim() }
        : {}),
    });
  }

  @Post('reels/publish') async publishReel(@Body() dto: PublishReelDto) {
    const result = await this.video.publishReel(dto);
    await this.instagramDaily?.markReelPublished(new Date(), result.externalId);
    return result;
  }

  @Post('publish-telegram')
  publishReelToTelegram(@Body() dto: PublishReelDto) {
    return this.video.publishReelToTelegram(dto);
  }

  @Get('reels/publish-status/:id')
  reelPublishStatus(@Param('id') id: string) {
    return this.video.reelPublishStatus(id);
  }

  @Post('reels/:file/cover/:mode')
  regenerateCover(@Param('file') filename: string, @Param('mode') mode: string, @Body() body: Record<string, unknown>) {
    if ((mode !== 'auto' && mode !== 'flux') ||
        (body?.title !== undefined && (typeof body.title !== 'string' || body.title.length > 200)) ||
        (body?.concept !== undefined && (typeof body.concept !== 'string' || body.concept.length > 600))) {
      throw new BadRequestException('Muqova sozlamalari noto‘g‘ri.');
    }
    return this.video.regenerateCover(filename, mode, body?.title, body?.concept);
  }

  @Get('reels/:file/cover')
  async cover(@Param('file') filename: string, @Res() response: Response) {
    const path = reelCoverPathForRequest(filename);
    const stat = await lstat(path).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink()) throw new NotFoundException('Muqova topilmadi.');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.type('image/jpeg').sendFile(path);
  }

  @Post('reels/:file/cover')
  @UseInterceptors(FileInterceptor('cover', {
    dest: reelUploadRoot,
    limits: { files: 1, fileSize: 8 * 1024 ** 2, fields: 0 },
  }))
  async uploadCover(@Param('file') filename: string, @UploadedFile() file?: StagedFile) {
    if (!file) throw new BadRequestException('JPG yoki PNG muqovani tanlang.');
    try {
      reelCoverPathForRequest(filename);
      await replaceReelCover(filename, file.path);
      return { coverReady: true };
    } catch {
      throw new BadRequestException('Yaroqli Reel va JPG yoki PNG muqovani tanlang.');
    } finally {
      await rm(file.path, { force: true });
    }
  }

  @Get('reels/:file')
  async download(@Param('file') name: string, @Query('inline') inline: string | undefined, @Res() response: Response) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:mp4|mp3)$/.test(name))
      throw new NotFoundException('Reels fayli topilmadi.');
    const path = reelDownloadPath(name);
    const stat = await lstat(path).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink()) throw new NotFoundException('Reels fayli topilmadi.');
    response.setHeader('Cache-Control', 'no-store');
    if (inline === '1') response.sendFile(path);
    else response.download(path, name);
  }
}
