import { Module } from '@nestjs/common';
import { WorkdirController } from './workdir.controller';

@Module({
  controllers: [WorkdirController],
})
export class WorkdirModule {}
