import { Injectable, inject } from '@angular/core';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { PageTitleState } from './page-title-state';

/**
 * Hands the route's `title` to PageTitleState, which owns the heading and the browser tab ("Projects - Acme Builders"). The router's
 * own strategy would set the tab to the bare route title and leave the heading blank.
 */
@Injectable({ providedIn: 'root' })
export class AppTitleStrategy extends TitleStrategy {
  private readonly pageTitle = inject(PageTitleState);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.pageTitle.setRouteTitle(this.buildTitle(snapshot) ?? '');
  }
}
