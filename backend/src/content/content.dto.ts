import { IsString, IsInt, Min, Matches, MaxLength } from 'class-validator';

export class UpdateDraftDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(12000)
  text!: string;

  @IsInt()
  @Min(1)
  expectedRevision!: number;
}
