import { provideHttpClient, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withPreloading,
  withRouterConfig,
} from '@angular/router';
import { routes } from './app.routes';
import { apiErrorInterceptor } from './core/api/api-error-interceptor';
import { authInterceptor } from './core/api/auth-interceptor';
import { AppTitleStrategy } from './core/layout/app-title-strategy';
import { NavigationFailure } from './core/navigation/navigation-failure';
import { PreloadAfterRender } from './core/navigation/preload-after-render';
import { SessionState } from './core/session/session-state';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: TitleStrategy, useExisting: AppTitleStrategy },
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      // When a "Leave this page?" question is answered "stay", Back leaves the address bar where it was.
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
      // A page that cannot be opened shows "Can't load this page" with Try again; an old copy of the app reloads once.
      withNavigationErrorHandler((error) => inject(NavigationFailure).handle(error)),
      withPreloading(PreloadAfterRender),
    ),
    // Order matters: a failure travels back up this list, so the error mapper (last) runs first and the auth interceptor sees
    // an ApiError rather than a raw HTTP error.
    provideHttpClient(
      withInterceptors([authInterceptor, apiErrorInterceptor]),
      withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
    ),
    // Before anything shows: get the anti-forgery cookie and find out whether a session already exists.
    provideAppInitializer(() => inject(SessionState).initialize()),
  ],
};
