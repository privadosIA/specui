import { Module } from '@nestjs/common';
import { GitController } from './git.controller';
import { GitInspectService } from './git-inspect.service';

@Module({
  controllers: [GitController],
  providers: [GitInspectService],
})
export class GitModule {}
