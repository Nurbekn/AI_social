import { IsUUID, IsString, MaxLength, Matches } from 'class-validator';
import { UpdatePromptDto } from '../../agents/dto/agent.dto';

export class CreateApprovalDto extends UpdatePromptDto {
  @IsUUID()
  agentId!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  reason!: string;
}
