import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  StreamableFile,
} from '@nestjs/common';
import { ContentService } from './content.service';
import { UpdateDraftDto } from './content.dto';

@Controller('content/drafts')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Get() findAll() {
    return this.content.findAll();
  }
  @Get(':id') findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.content.findOne(id);
  }
  @Get(':id/image')
  @Header('Cache-Control', 'no-store')
  async image(@Param('id', ParseUUIDPipe) id: string) {
    const image = await this.content.getImage(id);
    return new StreamableFile(image, {
      type: 'image/png',
      disposition: 'inline',
      length: image.length,
    });
  }
  @Patch(':id') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDraftDto,
  ) {
    return this.content.updateText(id, dto);
  }
}
