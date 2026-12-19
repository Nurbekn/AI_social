import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DraftImageService } from './draft-image.service';
import { ImageRequestDto, PrepareImageDto } from './draft-image.dto';
import { imageByteLimit } from './image-normalization';

@Controller('content/drafts/:draftId/assets')
export class DraftImageController {
  constructor(private readonly images: DraftImageService) {}

  @Get()
  inspect(@Param('draftId', ParseUUIDPipe) draftId: string) {
    return this.images.inspect(draftId);
  }

  @Post()
  prepare(
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Body() dto: PrepareImageDto,
  ) {
    return this.images.prepare(draftId, dto);
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: imageByteLimit, files: 1, fields: 4, fieldSize: 128 },
    }),
  )
  upload(
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Body() dto: ImageRequestDto,
  ) {
    if (!file?.buffer) throw new BadRequestException('Image file required');
    return this.images.prepare(
      draftId,
      { ...dto, kind: 'UPLOAD' },
      file.buffer,
    );
  }

  @Get(':id/image')
  @Header('Cache-Control', 'no-store')
  async image(
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return new StreamableFile(await this.images.getImage(draftId, id), {
      type: 'image/png',
      disposition: 'inline',
    });
  }
}
