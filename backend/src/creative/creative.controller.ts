import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { Response } from 'express';
import { CreativeService } from './creative.service';
import { RenderGraphicDto } from './creative.dto';
import {
  ImagePolishService,
  type ImagePolishAspect,
  type ImagePolishMode,
} from './image-polish.service';
import {
  RealMediaService,
  TELEGRAM_MAX_VIDEO_BYTES,
  type RealMediaType,
} from './real-media.service';

@Controller('creative')
export class CreativeController {
  constructor(
    private readonly creative: CreativeService,
    private readonly realMedia: RealMediaService,
    private readonly imagePolish: ImagePolishService,
  ) {}

  @Post('render')
  @Header('Cache-Control', 'no-store')
  async render(@Body() dto: RenderGraphicDto) {
    const image = await this.creative.render(dto);
    return new StreamableFile(image, {
      type: 'image/png',
      disposition: 'inline',
      length: image.length,
    });
  }

  @Post('real-media/search')
  searchRealMedia(
    @Body()
    body: {
      query?: string;
      sourceUrls?: string[];
      mediaType?: 'all' | 'photo' | 'video';
    } = {},
  ) {
    const mediaType =
      body?.mediaType === 'photo' || body?.mediaType === 'video' ? body.mediaType : 'all';
    return this.realMedia.searchRealMedia({
      query: typeof body?.query === 'string' ? body.query : '',
      sourceUrls: Array.isArray(body?.sourceUrls) ? body.sourceUrls : [],
      mediaType,
    });
  }

  @Post('drafts/:id/attach-media')
  attachRealMedia(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { url?: string; mediaType?: RealMediaType; sourceLabel?: string },
  ) {
    if (
      typeof body?.url !== 'string' ||
      !body.url.trim() ||
      (body.mediaType !== 'photo' && body.mediaType !== 'video')
    ) {
      throw new BadRequestException('Valid url and mediaType ("photo" | "video") are required');
    }
    return this.realMedia.attachRealMedia(id, {
      url: body.url.trim(),
      mediaType: body.mediaType,
      sourceLabel: typeof body.sourceLabel === 'string' ? body.sourceLabel : undefined,
    });
  }

  @Post('drafts/:id/upload-media')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: TELEGRAM_MAX_VIDEO_BYTES } }))
  uploadDraftMedia(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string; originalname: string },
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('PNG, JPG, WebP rasm yoki MP4 video yuklang.');
    }
    return this.realMedia.attachUploadedMedia(id, file);
  }

  @Post('drafts/:id/polish')
  polishDraftPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { mode?: ImagePolishMode; headline?: string; aspect?: ImagePolishAspect } = {},
  ) {
    if (body?.mode !== 'clean' && body?.mode !== 'editorial') {
      throw new BadRequestException('Valid mode ("clean" | "editorial") is required');
    }
    return this.imagePolish.polishDraftPhoto(id, {
      mode: body.mode,
      headline: typeof body?.headline === 'string' ? body.headline : undefined,
      aspect: body?.aspect === '1:1' ? '1:1' : '4:5',
    });
  }

  @Get('drafts/:id/video')
  async draftVideo(@Param('id', ParseUUIDPipe) id: string, @Res() response: Response) {
    const filePath = await this.realMedia.getDraftVideoPath(id);
    const info = await stat(filePath);
    response.setHeader('Content-Type', 'video/mp4');
    response.setHeader('Content-Length', String(info.size));
    response.setHeader('Cache-Control', 'no-store');
    createReadStream(filePath).pipe(response);
  }
}
