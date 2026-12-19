import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { DatabaseService } from '../database/database.service';
import { GptAccountsService } from './gpt-accounts.service';
import { GptAccountsController } from './gpt-accounts.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [GptAccountsController],
  providers: [GptAccountsService, { provide: 'DatabaseService', useExisting: DatabaseService }],
  exports: [GptAccountsService],
})
export class ProvidersModule {}
