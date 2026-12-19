import {
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  lstat,
  statfs,
  writeFile,
} from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseService } from '../database/database.service';
import { CreativeService } from '../creative/creative.service';
import {
  Prisma,
  type StudioProject,
  type WorkflowTask,
} from '../generated/prisma/client';
import {
  audioRoot,
  includeStill,
  localFile,
  mediaLimit,
  ownedPath,
  probe,
  podcastVideo,
  renderVideo,
  studioRoot,
  toolAvailable,
  stagedRoot,
  uploadRoot,
} from './local-media';
import { localTranscriber } from './transcription';
import { GoogleSpeechService } from './google-speech.service';
import { shortlistTranscript, transcriptWindow } from './studio-editorial';
import {
  carousel,
  choice,
  importSubtitles,
  invalid,
  record,
  seconds,
  string,
  uuid,
  video,
} from './studio-spec';

export type StudioWorkflow = {
  kind: 'studio-render' | 'studio-editorial';
  projectId: string;
  revision: number;
  stage:
    | 'render'
    | 'carousel'
    | 'highlights'
    | 'translation'
    | 'storyboard'
    | 'transcribe';
  slide: number | null;
  offset?: number;
  draftContext?: string;
  brandRevision?: number;
  brandLabel?: string;
  transcriptionMode?: 'local' | 'google';
};

type VideoSource = Awaited<ReturnType<typeof probe>> & {
  filename?: string;
  originalName?: string;
  reference?: string;
  rights?: string;
  imageId?: string;
};

@Injectable()
export class StudioService implements OnModuleInit {
  private readonly logger = new Logger(StudioService.name);

  async onModuleInit() {
    try {
      const names = await readdir(stagedRoot).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') return [];
          throw error;
        },
      );
      for (const name of names) {
        if (!/^[a-f0-9]{32}$/.test(name)) continue;
        const path = resolve(stagedRoot, name);
        const entry = await lstat(path).catch(() => null);
        if (entry?.isFile() && Date.now() - entry.mtimeMs > 24 * 3600000)
          await rm(path, { force: true });
      }
    } catch {
      this.logger.warn('Studio staging cleanup could not complete');
    }
  }

  constructor(
    private readonly db: DatabaseService,
    private readonly graphics: CreativeService,
    private readonly speech: GoogleSpeechService,
  ) {}

  async capabilities() {
    const [ffmpeg, ffprobe, whisper] = await Promise.all([
      toolAvailable('ffmpeg'),
      toolAvailable('ffprobe'),
      localTranscriber(),
    ]);
    return {
      ffmpeg,
      ffprobe,
      scheduler: process.env.ENABLE_LOCAL_SCHEDULER === 'true',
      transcription: 'SRT/VTT or owner transcript',
      whisper: !!whisper && ffmpeg,
      aiVideo: false,
      tts: this.speech.ttsReady && ffmpeg && ffprobe,
      cloudTranscribe: this.speech.transcribeReady && ffmpeg,
    };
  }

  list(archived: boolean) {
    return this.db.studioProject.findMany({
      where: { archived },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async project(id: string) {
    const project = await this.db.studioProject.findUnique({ where: { id } });
    if (!project) throw new NotFoundException('Studio project unavailable');
    return project;
  }

  async inspect(id: string) {
    const project = await this.project(id);
    const [history, current, workflows] = await Promise.all([
      this.db.studioRevision.findMany({
        where: { projectId: id },
        orderBy: { number: 'desc' },
        select: { number: true, createdAt: true },
        take: 50,
      }),
      this.version(id, project.revision),
      this.db.workflowPlan.findMany({
        where: { intelligence: { path: ['projectId'], equals: id } },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: {
          id: true,
          intelligence: true,
          tasks: {
            select: {
              id: true,
              key: true,
              status: true,
              detail: true,
              artifact: true,
            },
          },
        },
      }),
    ]);
    const versions = [
      current,
      ...history.filter(({ number }) => number < current.number),
    ];
    return { ...project, versions, workflows };
  }

  private async diskSpace(reserve: number) {
    await mkdir(studioRoot, { recursive: true, mode: 0o700 });
    const stats = await statfs(studioRoot);
    if (stats.bavail * stats.bsize < reserve + 128 * 1024 ** 2)
      invalid('Insufficient free disk space for Studio media');
  }

  async create(raw: unknown, upload?: { path: string; originalname: string }, projectId?: string) {
    try {
      return await this.createProject(raw, upload, projectId);
    } finally {
      if (upload) await rm(upload.path, { force: true });
    }
  }

  private async createProject(
    raw: unknown,
    upload?: { path: string; originalname: string },
    projectId?: string,
  ) : Promise<StudioProject> {
    const input = record(raw);
    const kind = choice(input.kind, ['carousel', 'video']);
    const title = string(input.title, 120);
    const brandId = uuid(input.brandId);
    const brand = await this.db.brandProfile.findUnique({
      where: { id: brandId },
    });
    if (!brand) throw new NotFoundException('Brand profile unavailable');
    const platform = choice(input.platform, [
      'telegram',
      'instagram',
      'linkedin',
    ]);
    const language = choice(input.language, ['uz', 'en']);
    const draftId = input.draftId ? uuid(input.draftId) : null;
    const draft = draftId
      ? await this.db.contentDraft.findUnique({
          where: { id: draftId },
          select: { brand: true, sourceUrls: true, activeImageId: true },
        })
      : null;
    if (draftId && (!draft || draft.brand !== brand.name))
      invalid('Select a draft belonging to this brand');
    if (projectId) {
      const existing = await this.db.studioProject.findUnique({ where: { id: projectId } });
      if (existing) {
        if (existing.kind !== kind || existing.brandId !== brandId || existing.platform !== platform ||
          existing.language !== language || existing.draftId !== draftId || existing.title !== title)
          throw new ConflictException('Request ID already used');
        return existing;
      }
    }
    let spec: Prisma.InputJsonObject;
    let source: VideoSource | undefined;
    let stored: string | undefined;
    try {
      if (kind === 'carousel') {
        spec = carousel(input.spec ?? {
          theme: 'technology',
          format: platform === 'instagram' ? 'portrait' : 'square',
          slides: [
            { title: Array.from(title).slice(0, 54).join(''), subtitle: language === 'uz' ? 'Tahrirlanadigan matn' : 'Editable copy', layout: 'editorial' },
            { title: language === 'uz' ? 'Xulosa' : 'Takeaway', subtitle: language === 'uz' ? 'Tahrirlanadigan matn' : 'Editable copy', layout: 'editorial' },
          ],
        });
      } else if (draft?.activeImageId && !input.filename && !upload) {
        const profile = { instagram: 9, telegram: 15, linkedin: 15 };
        const duration = seconds(input.duration ?? profile[platform], 180);
        spec = video(
          input.spec ?? {
            cuts: [{ start: 0, end: duration }],
            audio: 'silent',
          },
          duration,
        );
        source = {
          duration,
          width: 0,
          height: 0,
          audioTracks: 0,
          videoCodec: null,
          imageId: draft.activeImageId,
        };
      } else {
        source = await this.importSource(input, upload);
        stored = ownedPath('uploads', source.filename!);
        spec = video(
          input.spec ?? {
            cuts: [{ start: 0, end: Math.min(source.duration, 15) }],
          },
          source.duration,
        );
      }
      if (kind === 'video' && spec.audio === 'voiceover')
        invalid('Save the video project before attaching authorized narration');
      return await this.db.studioProject.create({
        data: {
          id: projectId,
          kind,
          title,
          brandId,
          platform,
          language,
          draftId,
          source,
          evidence: draft?.sourceUrls ?? [],
          versions: { create: { number: 1, spec, source } },
        },
      });
    } catch (error) {
      if (stored) await rm(stored, { force: true });
      if (projectId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        return this.createProject(raw, undefined, projectId);
      throw error;
    }
  }

  private async importSource(
    input: Record<string, unknown>,
    upload?: { path: string; originalname: string },
  ) {
    if (input.authorized !== true && input.authorized !== 'true')
      invalid('Confirm authorization to edit and reuse this source');
    const originalName = upload
      ? string(upload.originalname, 255)
      : string(input.filename, 84);
    const path = upload?.path ?? ownedPath('inbox', originalName);
    const stat = await localFile(path);
    const rights = string(input.rights, 500);
    const reference = input.reference
      ? string(input.reference, 1000)
      : undefined;
    if (reference) {
      const url = URL.canParse(reference) ? new URL(reference) : null;
      if (
        !url ||
        !['https:', 'http:'].includes(url.protocol) ||
        url.username ||
        url.password
      )
        invalid('Use an HTTP(S) provenance reference');
    }
    const extension = originalName.split('.').at(-1)?.toLowerCase();
    const podcastFormat = extension === 'mp3' || extension === 'wav'
      ? extension : extension === 'm4a' ? 'mov' : undefined;
    await this.diskSpace(podcastFormat ? stat.size + 64 * 1024 ** 2 : stat.size);
    const filename = randomUUID() + '.mp4';
    await mkdir(uploadRoot, { recursive: true, mode: 0o700 });
    const stored = ownedPath('uploads', filename);
    try {
      if (podcastFormat) await podcastVideo(path, stored, podcastFormat);
      else await copyFile(path, stored, constants.COPYFILE_EXCL);
      const metadata = await probe(stored);
      return {
        ...metadata,
        filename,
        originalName,
        rights,
        ...(reference ? { reference } : {}),
      };
    } catch (error) {
      await rm(stored, { force: true });
      throw error;
    }
  }

  async replaceSource(
    id: string,
    raw: unknown,
    upload?: { path: string; originalname: string },
  ) {
    try {
      const input = record(raw);
      const project = await this.project(id);
      this.source(project);
      const revision = Number(input.revision);
      if (
        !Number.isSafeInteger(revision) ||
        revision !== project.revision ||
        project.archived
      )
        throw new ConflictException('Project changed or is archived');
      const source = await this.importSource(input, upload);
      const previous = await this.version(id, revision);
      const spec = video(
        {
          ...record(previous.spec),
          cuts: [{ start: 0, end: Math.min(source.duration, 15) }],
          subtitles: 'none',
          transcript: [],
          translation: [],
          onScreen: [],
          audio: 'original',
          voiceover: '',
          voiceAsset: '',
        },
        source.duration,
      );
      try {
        return await this.saveRevision(id, revision, spec, source);
      } catch (error) {
        if (error instanceof ConflictException)
          await rm(ownedPath('uploads', source.filename), { force: true });
        throw error;
      }
    } finally {
      if (upload) await rm(upload.path, { force: true });
    }
  }

  source(project: StudioProject) {
    if (project.kind !== 'video' || !project.source)
      invalid('Video source unavailable');
    return project.source as VideoSource;
  }

  async version(projectId: string, number: number) {
    if (!Number.isSafeInteger(number) || number < 1)
      invalid('Invalid revision');
    const version = await this.db.studioRevision.findUnique({
      where: { projectId_number: { projectId, number } },
    });
    if (!version) throw new NotFoundException('Studio revision unavailable');
    return version;
  }

  private async archiveVoiceover(
    next: ReturnType<typeof video>,
    previous: ReturnType<typeof video>,
    authorized: boolean,
  ) {
    if (next.audio !== 'voiceover') return { ...next, voiceAsset: '' };
    if (previous.voiceAsset && previous.voiceover === next.voiceover)
      return { ...next, voiceAsset: previous.voiceAsset };
    if (!authorized || !/^[a-zA-Z0-9_-]{1,80}\.mp3$/.test(next.voiceover))
      invalid(
        'Confirm voice rights and select an MP3 file from the Studio inbox',
      );
    const inbox = ownedPath('inbox', next.voiceover);
    await localFile(inbox, 16 * 1024 ** 2);
    await probe(inbox, 'mp3');
    const bytes = await readFile(inbox);
    if (bytes.length > 16 * 1024 ** 2)
      invalid('Voiceover must be 16 MiB or smaller');
    const voiceAsset =
      createHash('sha256').update(bytes).digest('hex') + '.mp3';
    await this.diskSpace(bytes.length);
    await mkdir(audioRoot, { recursive: true, mode: 0o700 });
    await writeFile(resolve(audioRoot, voiceAsset), bytes, {
      flag: 'wx',
      mode: 0o600,
    }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    return { ...next, voiceAsset };
  }

  async edit(id: string, raw: unknown) {
    const input = record(raw);
    const project = await this.project(id);
    const previous = await this.version(id, project.revision);
    const revision = input.revision;
    if (revision !== project.revision || project.archived)
      throw new ConflictException('Project changed or is archived');
    const restored =
      typeof input.restore === 'number'
        ? await this.version(id, input.restore)
        : null;
    const source =
      project.kind === 'video'
        ? ((restored?.source ??
            previous.source ??
            project.source) as VideoSource)
        : undefined;
    let spec = restored?.spec ?? input.spec ?? previous.spec;
    if (typeof input.subtitleFile === 'string') {
      const duration = source?.duration ?? this.source(project).duration;
      const track = choice(input.track, ['transcript', 'translation']);
      spec = {
        ...record(spec),
        [track]: importSubtitles(string(input.subtitleFile, 512000), duration),
      };
    }
    const validated =
      project.kind === 'carousel'
        ? carousel(spec)
        : restored
          ? video(spec, source!.duration)
          : await this.archiveVoiceover(
              video(spec, source!.duration),
              video(previous.spec, this.source(project).duration),
              input.voiceAuthorized === true,
            );
    return this.saveRevision(id, revision, validated, source);
  }

  private saveRevision(
    id: string,
    revision: number,
    spec: Prisma.InputJsonObject,
    source?: VideoSource,
  ) {
    return this.db.$transaction(async (tx) => {
      const changed = await tx.studioProject.updateMany({
        where: { id, revision, archived: false },
        data: { revision: { increment: 1 }, source },
      });
      if (!changed.count)
        throw new ConflictException('Project revision changed');
      return tx.studioRevision.create({
        data: { projectId: id, number: revision + 1, spec, source },
      });
    });
  }

  async archive(id: string, archived: boolean) {
    await this.project(id);
    return this.db.studioProject.update({ where: { id }, data: { archived } });
  }

  async remove(id: string) {
    const cleanup = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012653)`;
      const project = await tx.studioProject.findUnique({ where: { id } });
      if (!project) throw new NotFoundException('Studio project unavailable');
      if (!project.archived)
        throw new ConflictException('Archive the project before deleting');
      const tasks = await tx.workflowTask.findMany({
        where: {
          workflow: { intelligence: { path: ['projectId'], equals: id } },
        },
        select: {
          id: true,
          status: true,
          leaseExpiresAt: true,
          requestId: true,
          operation: true,
        },
      });
      if (
        tasks.some(
          (task) =>
            [
              'RUNNING',
              'QUEUED',
              'WAITING_DEPENDENCY',
              'DEFERRED',
              'PAUSED',
              'WAITING_APPROVAL',
            ].includes(task.status) ||
            (task.leaseExpiresAt && task.leaseExpiresAt > new Date()),
        )
      )
        throw new ConflictException(
          'Cancel pending work before deleting this project',
        );
      const revisions = await tx.studioRevision.findMany({
        where: { projectId: id },
        select: { source: true },
      });
      const filenames = new Set(
        revisions.flatMap(({ source }) => {
          const media = source as VideoSource | null;
          return media?.filename ? [media.filename] : [];
        }),
      );
      if (await tx.contentDraft.count({ where: { publishingProjectId: id } }))
        throw new ConflictException(
          'Detach the render from the publication draft before deleting',
        );
      await tx.studioRevision.deleteMany({ where: { projectId: id } });
      await tx.studioProject.delete({ where: { id } });
      const source = project.kind === 'video' ? this.source(project) : null;
      if (source?.filename) filenames.add(source.filename);
      return {
        paths: [
          ...[...filenames].map((name) => ownedPath('uploads', name)),
          ...tasks
            .filter(
              (task) => task.operation === 'studio.render' && task.requestId,
            )
            .map((task) =>
              resolve(studioRoot, 'renders', uuid(task.requestId)),
            ),
        ],
      };
    });
    const outcomes = await Promise.allSettled(
      cleanup.paths.map((path) => rm(path, { recursive: true, force: true })),
    );
    const cleanupComplete = outcomes.every(
      (outcome) => outcome.status === 'fulfilled',
    );
    if (!cleanupComplete)
      this.logger.warn(
        'Studio project deleted but some local exports could not be removed',
      );
    return { deleted: true, cleanupComplete };
  }

  async image(project: StudioProject, id: string) {
    const image = await this.db.draftImageAsset.findFirst({
      where: { id, draftId: project.draftId ?? '', status: 'READY' },
      select: { bytes: true },
    });
    if (!image?.bytes) invalid('A selected image is unavailable in this draft');
    return Buffer.from(image.bytes);
  }

  async editorialInput(config: StudioWorkflow) {
    const project = await this.project(config.projectId);
    if (config.brandRevision !== undefined) {
      const brand = await this.db.brandProfile.findUnique({
        where: { id: project.brandId },
        select: { revision: true },
      });
      if (brand?.revision !== config.brandRevision)
        throw new ConflictException(
          'Brand DNA changed. Queue a new creative plan.',
        );
    }
    const version = await this.version(project.id, config.revision);
    if (project.archived) invalid('Project is archived');
    const source =
      project.kind === 'video'
        ? ((version.source as VideoSource | null) ?? this.source(project))
        : null;
    const cues =
      source && config.stage !== 'storyboard'
        ? video(version.spec, source.duration).transcript
        : null;
    const transcript = !cues
      ? []
      : config.offset === -1
        ? shortlistTranscript(cues)
        : transcriptWindow(cues, config.offset ?? 0);
    const base =
      config.stage === 'carousel' && config.slide !== null
        ? carousel(version.spec)
        : null;
    const targetSlide =
      base && config.slide !== null ? { base, index: config.slide } : undefined;
    if (targetSlide && !targetSlide.base.slides[targetSlide.index])
      invalid('Select an existing slide');
    const evidence = [
      {
        id: 'studio:' + project.id,
        content: JSON.stringify({
          platform: project.platform,
          language: project.language,
          title: project.title,
          duration: source?.duration,
          sources: project.evidence.slice(0, 3).map((url) => url.slice(0, 135)),
        }),
      },
    ];
    const parts: string[] = [];
    if (targetSlide) {
      const slide = targetSlide.base.slides[targetSlide.index];
      parts.push(
        JSON.stringify({
          selectedSlide: targetSlide.index + 1,
          theme: targetSlide.base.theme,
          format: targetSlide.base.format,
          current: {
            title: slide.title,
            subtitle: slide.subtitle,
            layout: slide.layout,
          },
          narrative: targetSlide.base.slides.map((item) => item.title),
        }),
      );
    }
    if (config.draftContext) {
      for (let start = 0; start < config.draftContext.length; start += 550)
        parts.push(config.draftContext.slice(start, start + 550));
    }
    let transcriptPart = '';
    for (const [index, cue] of transcript.entries()) {
      const line = JSON.stringify([
        index,
        cue.start,
        cue.end,
        cue.text,
        cue.speaker,
      ]);
      if (transcriptPart.length + line.length >= 780) {
        parts.push(transcriptPart);
        transcriptPart = '';
      }
      transcriptPart += line + '\n';
    }
    if (transcriptPart) parts.push(transcriptPart);
    evidence.push(
      ...parts.map((content, index) => ({
        id: 'studio-part:' + index,
        content,
      })),
    );
    return {
      project,
      transcript,
      evidence,
      duration: source?.duration,
      targetSlide,
    };
  }

  async inputMedia(id: string) {
    const source = this.source(await this.project(id));
    if (!source.filename)
      throw new NotFoundException('This project uses a still image');
    const path = ownedPath('uploads', source.filename);
    await localFile(path);
    return path;
  }

  async renderedMedia(id: string, taskId: string, filename: string) {
    await this.project(id);
    const task = await this.db.workflowTask.findUnique({
      where: { id: taskId },
      include: { workflow: true },
    });
    if (
      !task ||
      task.status !== 'COMPLETED' ||
      task.operation !== 'studio.render' ||
      record(task.workflow.intelligence).projectId !== id
    )
      throw new NotFoundException('Render unavailable');
    const result = record(task.artifact);
    if (!Array.isArray(result.files) || !result.files.includes(filename))
      throw new NotFoundException('Export unavailable');
    if (!/^(slide-[1-6]\.png|video\.mp4|thumbnail\.png)$/.test(filename))
      invalid('Invalid export');
    const path = resolve(studioRoot, 'renders', uuid(result.attempt), filename);
    await localFile(path);
    return path;
  }

  async slideCollection(id: string, taskId: string) {
    const task = await this.db.workflowTask.findUnique({
      where: { id: taskId },
    });
    const files: unknown = task?.artifact && record(task.artifact).files;
    if (
      !Array.isArray(files) ||
      files.length < 2 ||
      !files.every((file, index) => file === `slide-${index + 1}.png`)
    )
      throw new NotFoundException('Render a complete carousel first');
    return Promise.all(
      (files as string[]).map(async (name) => ({
        name,
        path: await this.renderedMedia(id, taskId, name),
      })),
    );
  }

  directory(task: WorkflowTask) {
    return resolve(studioRoot, 'renders', uuid(task.requestId));
  }

  async transcribe(
    task: WorkflowTask,
    config: StudioWorkflow,
    signal: AbortSignal,
    progress: (fraction: number) => void,
  ) {
    const project = await this.project(config.projectId);
    if (project.archived) invalid('Restore this project before transcribing');
    const version = await this.version(project.id, config.revision);
    const source =
      (version.source as VideoSource | null) ?? this.source(project);
    const google = config.transcriptionMode === 'google';
    const maxDuration = google ? 300 : 3600;
    if (!source.filename || !source.audioTracks || source.duration > maxDuration)
      invalid(
        google
          ? 'Google transcription pilot supports up to 5 minutes'
          : 'Local transcription needs an audio track and a source up to one hour long',
      );
    const transcriber = google
      ? this.speech.transcriber()
      : await localTranscriber();
    if (!transcriber)
      invalid(
        google
          ? 'Google transcription is not configured'
          : 'Install whisper-cli and set STUDIO_WHISPER_MODEL, or import SRT/VTT',
      );
    const cacheKey = createHash('sha256')
      .update(source.filename + ':' + transcriber.key)
      .digest('hex');
    const cached = await this.db.workflowTask.findFirst({
      where: {
        status: 'COMPLETED',
        artifact: { path: ['transcriptionCacheKey'], equals: cacheKey },
        workflow: { intelligence: { path: ['projectId'], equals: project.id } },
      },
      select: { artifact: true },
    });
    if (cached?.artifact)
      return record(cached.artifact) as Prisma.InputJsonObject;
    await this.diskSpace(128 * 1024 ** 2);
    const directory = this.directory(task);
    const input = ownedPath('uploads', source.filename);
    await localFile(input);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    try {
      const transcript = await transcriber.run(
        input,
        source.duration,
        directory,
        signal,
        progress,
      );
      return {
        transcript,
        transcriptionCacheKey: cacheKey,
        transcriptionProvider: google
          ? 'gemini-transcribe-1'
          : 'local-whisper',
      };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  async generateVoiceover(id: string, raw: unknown) {
    const input = record(raw);
    const project = await this.project(id);
    if (
      project.kind !== 'video' ||
      project.archived ||
      project.revision !== input.revision
    ) {
      throw new ConflictException('Project changed or is unavailable');
    }
    if (input.cloudApproved !== true)
      invalid('Confirm permission to send narration to Google');
    if (typeof input.text !== 'string') invalid('Invalid narration text');
    return this.speech.generateVoice(input.text);
  }

  async render(
    task: WorkflowTask,
    config: StudioWorkflow,
    signal: AbortSignal,
    progress: (fraction: number) => void,
  ) {
    const project = await this.project(config.projectId);
    if (project.archived) invalid('Restore this project before rendering');
    const version = await this.version(project.id, config.revision);
    const directory = this.directory(task);
    await this.diskSpace(
      project.kind === 'video' ? 256 * 1024 ** 2 : 16 * 1024 ** 2,
    );
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const result = {
      attempt: task.requestId!,
      projectId: project.id,
      revision: version.number,
    };
    if (project.kind === 'video') {
      const source =
        (version.source as VideoSource | null) ?? this.source(project);
      const input = source.imageId
        ? await includeStill(
            directory,
            await this.image(project, source.imageId),
          )
        : {
            path: ownedPath('uploads', source.filename!),
            audioTracks: source.audioTracks,
          };
      try {
        const spec = video(version.spec, source.duration);
        const stills = new Map<string, string>();
        for (const { imageId } of spec.cuts) {
          if (imageId && !stills.has(imageId)) {
            const file = await includeStill(
              directory,
              await this.image(project, imageId),
              'art-' + stills.size + '.png',
            );
            stills.set(imageId, file.path);
          }
        }
        return {
          ...result,
          ...(await renderVideo(
            directory,
            input,
            spec,
            stills,
            signal,
            progress,
          )),
        };
      } finally {
        const entries = await readdir(directory);
        for (const name of entries.filter(
          (name) => name !== 'video.mp4' && name !== 'thumbnail.png',
        ))
          await rm(resolve(directory, name), { force: true });
      }
    }
    const brand = await this.db.brandProfile.findUniqueOrThrow({
      where: { id: project.brandId },
    });
    const spec = carousel(version.spec);
    const files: string[] = [];
    const brandName = Array.from(config.brandLabel ?? brand.name)
      .slice(0, 32)
      .join('');
    for (const [index, slide] of spec.slides.entries()) {
      signal.throwIfAborted();
      if (config.slide !== null && index !== config.slide) continue;
      const image = slide.imageId
        ? await this.image(project, slide.imageId)
        : undefined;
      if (slide.layout === 'image' && !image)
        invalid('Select a ready draft image for the image layout');
      if (
        slide.layout === 'chart' &&
        (!slide.sourceUrl || !project.evidence.includes(slide.sourceUrl))
      )
        invalid(
          'Select an existing source URL from the draft evidence for this chart',
        );
      const sourceLabel = slide.sourceUrl
        ? new URL(slide.sourceUrl).hostname.slice(0, 55)
        : undefined;
      const bytes = await this.graphics.render(
        { ...slide, brand: brandName, theme: spec.theme, format: spec.format },
        {
          index: index + 1,
          total: spec.slides.length,
          layout: slide.layout,
          labels: slide.labels,
          chart: slide.chart,
          sourceLabel,
          image,
        },
      );
      const filename = `slide-${index + 1}.png`;
      await writeFile(resolve(directory, filename), bytes, {
        flag: 'wx',
        mode: 0o600,
      });
      files.push(filename);
      progress(files.length / (config.slide === null ? spec.slides.length : 1));
    }
    if (!files.length) invalid('Slide is outside the current carousel');
    return {
      ...result,
      files,
      width: 1080,
      height: spec.format === 'portrait' ? 1350 : 1080,
    };
  }
}

export { mediaLimit };
