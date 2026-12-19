import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { IsString, Matches, MaxLength, IsArray, IsUUID, ArrayMinSize, ArrayMaxSize, ArrayUnique } from 'class-validator';
import { MeetingsService } from './meetings.service';

class StartMeetingDto {
  @IsString() @Matches(/\S/) @MaxLength(200) topic!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @ArrayUnique() @IsUUID(undefined, { each: true }) participantIds!: string[];
}
class DiscussMeetingDto {
  @IsString() @Matches(/\S/) @MaxLength(1500) question!: string;
}
class MeetingDecisionDto {
  @IsUUID() agentId!: string;
  @IsString() @Matches(/\S/) @MaxLength(1500) task!: string;
  @IsString() @Matches(/\S/) @MaxLength(500) deliverable!: string;
}

@Controller('meetings')
export class MeetingsController {
  constructor(private readonly meetings: MeetingsService) {}
  @Get() snapshot() { return this.meetings.snapshot(); }
  @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.meetings.get(id); }
  @Post() start(@Body() dto: StartMeetingDto) { return this.meetings.start(dto.topic, dto.participantIds); }
  @Post(':id/discuss') discuss(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DiscussMeetingDto) { return this.meetings.discuss(id, dto.question); }
  @Post(':id/end') end(@Param('id', ParseUUIDPipe) id: string) { return this.meetings.end(id); }
  @Get(':id/decisions') decisions(@Param('id', ParseUUIDPipe) id: string) { return this.meetings.decisions(id); }
  @Post(':id/decisions') createDecision(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MeetingDecisionDto) { return this.meetings.createDecision(id, dto.agentId, dto.task, dto.deliverable); }
}
