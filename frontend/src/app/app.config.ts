import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    // Zone.js explícito: desde Angular 21 una app nueva es zoneless por defecto; esta sigue con zone.
    provideZoneChangeDetection(),
    provideRouter(routes),
    provideHttpClient(withXhr()),
  ],
};
