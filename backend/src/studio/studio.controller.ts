import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createReadStream, mkdirSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { WorkflowService } from '../orchestration/workflow.service';
import { StudioService, mediaLimit } from './studio.service';
import { mediaCookie, mediaLifetime, signMediaAccess } from './media-access';
import { stagedRoot, outputCaptions } from './local-media';
import {
  choice,
  exportSubtitles,
  invalid,
  record,
  uuid,
  video,
} from './studio-spec';

@Controller('studio/projects')
export class StudioController {
  constructor(
    private readonly studio: StudioService,
    private readonly workflows: WorkflowService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  list(@Query('archived') archived?: string) {
    return this.studio.list(archived === 'true');
  }

  @Get('capabilities')
  capabilities() {
    return this.studio.capabilities();
  }

  @Post()
  create(@Body() body: unknown) {
    return this.studio.create(body);
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('video', {
      dest: stagedRoot,
      limits: { fileSize: mediaLimit, files: 1, fields: 10, fieldSize: 8192 },
    }),
  )
  upload(
    @Body() body: unknown,
    @UploadedFile() file?: { path: string; originalname: string },
  ) {
    if (!file) invalid('Choose an authorized video file');
    return this.studio.create({ ...record(body), kind: 'video' }, file);
  }

  @Get(':id')
  inspect(@Param('id', ParseUUIDPipe) id: string) {
    return this.studio.inspect(id);
  }

  @Patch(':id')
  edit(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.studio.edit(id, body);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.studio.remove(id);
  }

  @Post(':id/archive')
  archive(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { archived } = record(body);
    if (typeof archived !== 'boolean') invalid('Specify the archive state');
    return this.studio.archive(id, archived);
  }

  @Post(':id/workflows')
  queue(@Param('id', ParseUUIDPipe) id: string, @Body() raw: unknown) {
    const input = record(raw);
    const stage = choice(input.stage, [
      'render',
      'carousel',
      'highlights',
      'translation',
      'storyboard',
      'transcribe',
    ]);
    const transcriptionMode = choice(
      input.transcriptionMode ?? 'local',
      ['local', 'google'] as const,
    );
    if (
      transcriptionMode === 'google' &&
      (stage !== 'transcribe' || input.cloudApproved !== true)
    ) invalid('Confirm permission to send audio to Google');
    const slide = input.slide ?? null;
    const offset = input.offset ?? 0;
    if (
      (slide !== null && typeof slide !== 'number') ||
      typeof offset !== 'number' ||
      !Number.isSafeInteger(offset) ||
      offset < (stage === 'highlights' ? -1 : 0) ||
      offset > 1799
    )
      invalid('Invalid slide or cue offset');
    return this.workflows.createStudio(
      uuid(input.requestId),
      `Studio ${stage} ${id} ${slide ?? 'all'} ${offset} ${transcriptionMode}`,
      id,
      stage,
      slide,
      offset,
      false,
      transcriptionMode,
    );
  }

  @Post(':id/voiceover')
  generateVoiceover(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.studio.generateVoiceover(id, body);
  }

  @Post(':id/source')
  replaceSource(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.studio.replaceSource(id, body);
  }

  @Post(':id/source/upload')
  @UseInterceptors(
    FileInterceptor('video', {
      dest: stagedRoot,
      limits: { fileSize: mediaLimit, files: 1, fields: 6, fieldSize: 8192 },
    }),
  )
  replaceUpload(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @UploadedFile() file?: { path: string; originalname: string },
  ) {
    if (!file) invalid('Choose an authorized video file');
    return this.studio.replaceSource(id, body, file);
  }

  @Post(':id/media-access')
  async mediaAccess(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.studio.project(id);
    const expires = Math.floor(Date.now() / 1000) + mediaLifetime;
    const secret = Buffer.from(
      this.config.getOrThrow<string>('OWNER_API_TOKEN'),
      'hex',
    );
    response
      .cookie(
        mediaCookie,
        expires + '.' + signMediaAccess(secret, id, expires),
        {
          httpOnly: true,
          sameSite: 'strict',
          maxAge: mediaLifetime * 1000,
          path: '/api/studio/projects/' + id + '/',
        },
      )
      .set('Cache-Control', 'no-store');
    return { expires };
  }

  @Get(':id/source')
  async source(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    response
      .type('video/mp4')
      .set('Cache-Control', 'no-store')
      .sendFile(await this.studio.inputMedia(id));
  }

  @Get(':id/renders/:taskId/:file')
  async render(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('file') file: string,
    @Res() response: Response,
  ) {
    response.set('Cache-Control', 'no-store');
    if (file === 'slides.tar') {
      const slides = await this.studio.slideCollection(id, taskId);
      const stream = Readable.from(tar(slides));
      response.attachment('slides.tar');
      stream.on('error', () => response.destroy());
      response.on('close', () => stream.destroy());
      stream.pipe(response);
      return;
    }
    response.sendFile(await this.studio.renderedMedia(id, taskId, file));
  }

  @Get(':id/subtitles/:revision/:format')
  async subtitles(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revision', ParseIntPipe) revision: number,
    @Param('format') rawFormat: string,
    @Query('track') rawTrack: string,
    @Query('timeline') timeline?: string,
  ) {
    const format = choice(rawFormat, ['srt', 'vtt']);
    const track = choice(rawTrack, ['transcript', 'translation']);
    const project = await this.studio.project(id);
    const version = await this.studio.version(id, revision);
    const spec = video(
      version.spec,
      this.studio.source({
        ...project,
        source: version.source ?? project.source,
      }).duration,
    );
    const cues =
      timeline === 'clip'
        ? outputCaptions({
            ...spec,
            subtitles: track === 'translation' ? 'translated' : 'original',
          })
        : spec[track];
    return new StreamableFile(Buffer.from(exportSubtitles(cues, format)), {
      type:
        format === 'vtt' ? 'text/vtt; charset=utf-8' : 'application/x-subrip',
      disposition: `attachment; filename="captions.${format}"`,
    });
  }
}

// Multer's string destination creates the staging directory. Restrict its access.
mkdirSync(stagedRoot, { recursive: true, mode: 0o700 });

async function* tar(files: { name: string; path: string }[]) {
  const block = 512;
  for (const { name, path } of files) {
    const { size } = await stat(path);
    const header = Buffer.alloc(block);
    header.write(name, 0, 100, 'utf8');
    header.write('0000600\0', 100, 'ascii');
    header.write('0000000\0', 108, 'ascii');
    header.write('0000000\0', 116, 'ascii');
    header.write(size.toString(8).padStart(11, '0') + '\0', 124, 'ascii');
    header.write('00000000000\0', 136, 'ascii');
    header.fill(32, 148, 156);
    header.write('0', 156, 'ascii');
    header.write('ustar\0' + '00', 257, 'ascii');
    const checksum = header.reduce((total, byte) => total + byte, 0);
    header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
    yield header;
    yield* createReadStream(path);
    const padding = (block - (size % block)) % block;
    if (padding) yield Buffer.alloc(padding);
  }
  yield Buffer.alloc(block * 2);
}
