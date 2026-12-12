import { Body, Controller, Get, Put } from '@nestjs/common';
import { SettingsService } from './settings.service';

/** `api/settings` — ajustes del servidor guardados en `~/.specui/settings.json`. */
@Controller('api/settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get() {
    return this.settings.get();
  }

  /** Cada sección presente reemplaza a la guardada; las ausentes se conservan. 400 con `field` si algo no vale. */
  @Put()
  update(@Body() body: unknown) {
    return this.settings.update(body);
  }
}
