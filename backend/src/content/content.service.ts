import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { UpdateDraftDto } from './content.dto';

interface GeneratedDraft {
  copyRunId: string;
  designerRunId: string;
  topic: string;
  brand: string;
  format: 'square' | 'portrait';
  text: string;
  image: Buffer;
  platform?: 'telegram' | 'instagram';
  editorialBriefId?: string;
  sourceUrls?: string[];
}

const draftSelect = {
  id: true,
  copyRunId: true,
  designerRunId: true,
  topic: true,
  brand: true,
  format: true,
  text: true,
  platform: true,
  editorialBriefId: true,
  sourceUrls: true,
  activeImageId: true,
  publishingProjectId: true,
  publishingTaskId: true,
  publishingTextOnly: true,
  recommendedMedia: true,
  sourceIds: true,
  opportunityId: true,
  language: true,
  revision: true,
  automaticHold: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class ContentService {
  constructor(private readonly db: DatabaseService) {}

  async saveGenerated(input: GeneratedDraft) {
    if (
      !input.text.trim() ||
      input.text.length > 12000 ||
      input.image.length === 0 ||
      input.image.length > 4 * 1024 * 1024
    )
      throw new BadRequestException('Invalid draft size');
    const draft = await this.db.contentDraft.upsert({
      where: { copyRunId: input.copyRunId },
      update: {},
      create: {
        ...input,
        sourceUrls: input.sourceUrls ?? [],
        image: new Uint8Array(input.image),
      },
      select: draftSelect,
    });
    if (
      draft.designerRunId !== input.designerRunId ||
      draft.topic !== input.topic ||
      draft.brand !== input.brand ||
      draft.format !== input.format ||
      draft.editorialBriefId !== (input.editorialBriefId ?? null) ||
      draft.platform !== (input.platform ?? null) ||
      JSON.stringify(draft.sourceUrls) !==
        JSON.stringify(input.sourceUrls ?? [])
    )
      throw new ConflictException('Workflow already belongs to another draft');
    return draft;
  }

  findAll() {
    return this.db.contentDraft.findMany({
      select: draftSelect,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async findOne(id: string) {
    const draft = await this.db.contentDraft.findUnique({
      where: { id },
      select: draftSelect,
    });
    if (!draft) throw new NotFoundException('Draft not found');
    return draft;
  }

  async getImage(id: string): Promise<Buffer> {
    const draft = await this.db.contentDraft.findUnique({
      where: { id },
      select: { image: true, activeImage: { select: { bytes: true } } },
    });
    const image = draft?.activeImage?.bytes ?? draft?.image;
    if (!image) throw new NotFoundException('Image not found');
    return Buffer.from(image);
  }

  updateText(id: string, dto: UpdateDraftDto) {
    return this.db.$transaction(async (tx) => {
      const updated = await tx.contentDraft.updateMany({
        where: { id, revision: dto.expectedRevision },
        data: {
          text: dto.text.trim(),
          revision: { increment: 1 },
          copyRevision: { increment: 1 },
        },
      });
      if (updated.count !== 1)
        throw new ConflictException('Draft missing or revision changed');
      return tx.contentDraft.findUniqueOrThrow({
        where: { id },
        select: draftSelect,
      });
    });
  }
}
