import { IsString, IsIn, MaxLength, Matches } from 'class-validator';

export class RenderGraphicDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(54)
  title!: string;

  @IsString()
  @MaxLength(144)
  subtitle!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(32)
  brand!: string;

  @IsIn(['technology', 'minimal', 'creative'])
  theme!: 'technology' | 'minimal' | 'creative';

  @IsIn(['square', 'portrait'])
  format!: 'square' | 'portrait';
}
