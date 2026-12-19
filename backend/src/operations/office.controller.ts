import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { OfficeService } from '../atlas-command/office.service';
import { DatabaseService } from '../database/database.service';
import { OfficeDirectorService } from './office-director.service';
import { OfficeReportsService } from './office-reports.service';
import { ChannelDnaService } from './channel-dna.service';
import {
  BrandOfficeDto,
  BrandOnboardingDto,
  DraftHoldDto,
  OfficeBlackoutDto,
  OfficeInboxDto,
  OfficePauseDto,
  OfficeScheduleDto,
} from './office.dto';

@Controller('office')
export class OfficeController {
  constructor(
    private readonly db: DatabaseService,
    private readonly office: OfficeService,
    private readonly director: OfficeDirectorService,
    private readonly reports: OfficeReportsService,
    private readonly channelDna: ChannelDnaService,
  ) {}

  @Patch('pause') async pause(@Body() dto: OfficePauseDto) {
    const policy = await this.director.pause(dto.paused);
    return { officePaused: policy.officePaused };
  }

  @Get('inbox') inbox(@Query('archived') archived: string) {
    return this.office.items(archived === 'true');
  }
  @Get('inbox/:id') item(@Param('id', ParseUUIDPipe) id: string) {
    return this.office.item(id);
  }
  @Patch('inbox/:id') updateInbox(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OfficeInboxDto,
  ) {
    return this.office.updateItem(id, dto);
  }
  @Post('inbox/bulk') bulkUpdateInbox(
    @Body() body: { ids?: unknown; status?: unknown },
  ) {
    if (
      !Array.isArray(body?.ids) ||
      !body.ids.every((id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)) ||
      (body.status !== 'read' && body.status !== 'resolved' && body.status !== 'archived')
    ) {
      throw new BadRequestException('Valid ids array and status (read | resolved | archived) are required');
    }
    return this.office.bulkUpdateItems(body.ids, body.status);
  }

  @Get('brands') brands() {
    return this.db.brandProfile.findMany({
      select: { id: true, name: true, language: true, office: true },
      orderBy: { name: 'asc' },
    });
  }
  @Patch('brands/:id') configure(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BrandOfficeDto,
  ) {
    return this.director.configure(id, dto);
  }
  @Get('brands/:id/reserve') reserve(@Param('id', ParseUUIDPipe) id: string) {
    return this.reports.reserve(id);
  }
  @Post('brands/:id/scan-channel') scanChannel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { telegramUsername?: string } = {},
  ) {
    return this.channelDna.scanChannel(
      id,
      typeof body?.telegramUsername === 'string' ? body.telegramUsername : undefined,
    );
  }
  @Post('schedule') schedule(@Body() dto: OfficeScheduleDto) {
    return this.director.schedule(dto);
  }
  @Patch('slots/:slotId/draft') pinSlotDraft(
    @Param('slotId') slotId: string,
    @Body() body: { draftId?: string | null },
  ) {
    const draftId =
      body?.draftId === null || body?.draftId === ''
        ? null
        : typeof body?.draftId === 'string' && /^[0-9a-f-]{36}$/i.test(body.draftId)
          ? body.draftId
          : undefined;
    if (draftId === undefined) {
      throw new BadRequestException('Valid draftId (UUID) or null is required');
    }
    return this.office.pinSlotDraft(slotId, draftId);
  }
  @Post('blackouts') blackout(@Body() dto: OfficeBlackoutDto) {
    if (
      ![dto.startsAt, dto.endsAt].every((value) =>
        /(?:Z|[+-]\d\d:\d\d)$/.test(value),
      )
    )
      throw new BadRequestException('Explicit timezone offsets are required');
    return this.director.blackout(new Date(dto.startsAt), new Date(dto.endsAt));
  }
  @Post('onboarding') propose(@Body() dto: BrandOnboardingDto) {
    return this.director.proposeBrand(dto);
  }
  @Post('onboarding/:id/approve') approve(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.director.approveBrand(id);
  }
  @Patch('drafts/:id/hold') async hold(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DraftHoldDto,
  ) {
    const result = await this.db.contentDraft.updateMany({
      where: { id, revision: dto.revision },
      data: { automaticHold: dto.held, revision: { increment: 1 } },
    });
    if (!result.count)
      throw new ConflictException('Draft changed or unavailable');
    return { id, automaticHold: dto.held, revision: dto.revision + 1 };
  }
}
