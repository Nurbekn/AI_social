import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { EditorialService } from './editorial.service';
import {
  CreateBrandDto,
  UpdateBrandDto,
  CreateBriefDto,
  WriteContentDto,
} from './editorial.dto';

@Controller('editorial')
export class EditorialController {
  constructor(private readonly editorial: EditorialService) {}
  @Get('brands') brands() {
    return this.editorial.listBrands();
  }
  @Post('brands') createBrand(@Body() dto: CreateBrandDto) {
    return this.editorial.createBrand(dto);
  }
  @Patch('brands/:id') updateBrand(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBrandDto,
  ) {
    return this.editorial.updateBrand(id, dto);
  }
  @Post('briefs') brief(@Body() dto: CreateBriefDto) {
    return this.editorial.createBrief(dto);
  }
  @Post('write') write(@Body() dto: WriteContentDto) {
    return this.editorial.write(dto);
  }
}
