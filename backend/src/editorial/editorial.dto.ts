import {
  IsString,
  IsUUID,
  IsIn,
  IsArray,
  IsInt,
  Min,
  Matches,
  MaxLength,
  ArrayMinSize,
  ArrayMaxSize,
  ArrayUnique,
} from 'class-validator';

export class CreateBrandDto {
  @IsString() @Matches(/\S/) @MaxLength(32) name!: string;
  @IsString() @MaxLength(500) audience!: string;
  @IsString() @MaxLength(300) tone!: string;
  @IsIn(['uz', 'en', 'ru']) language!: 'uz' | 'en' | 'ru';
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  keywords!: string[];
  @IsString() @MaxLength(600) rules!: string;
}

export class UpdateBrandDto extends CreateBrandDto {
  @IsInt() @Min(1) expectedRevision!: number;
}

export class CreateBriefDto {
  @IsUUID() brandId!: string;
  @IsUUID() researcherRequestId!: string;
  @IsUUID() trendRequestId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  sourceIds!: string[];
}

export class WriteContentDto {
  @IsUUID() briefId!: string;
  @IsUUID() copywriterRequestId!: string;
  @IsUUID() designerRequestId!: string;
  @IsString() @Matches(/\S/) @MaxLength(200) topic!: string;
  @IsIn(['telegram', 'instagram']) platform!: 'telegram' | 'instagram';
}
