import { Component, Input, ChangeDetectionStrategy } from '@angular/core';

/**
 * Prologic Academy logo — the official wordmark ("prologic" in dark blue,
 * "ACADEMY" in black, trademark R).
 *
 * One raster asset is used at every size: only the height is set and the width
 * follows the asset's 390×97 aspect ratio, so the logo can never be stretched.
 *
 *   <app-brand-logo></app-brand-logo>                 for light backgrounds (default)
 *   <app-brand-logo theme="dark"></app-brand-logo>    for dark backgrounds
 */
@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-brand-logo',
  template: `
    <img class="brand" [src]="src" [style.height.px]="height" [attr.alt]="alt">
  `,
  styles: [`
    :host { display: inline-flex; line-height: 1; }
    .brand {
      display: block;
      width: auto;
      max-width: 100%;
      user-select: none;
    }
  `]
})
export class BrandLogoComponent {
  /** 'light' = for light backgrounds (full colour); 'dark' = white knockout for dark backgrounds */
  @Input() theme: 'dark' | 'light' = 'light';
  /** Logo height in px; width follows the asset's aspect ratio automatically */
  @Input() height = 38;
  @Input() alt = 'Prologic Academy';

  get src(): string {
    return this.theme === 'dark'
      ? 'assets/img/brand/prologic-academy-logo-white.png'
      : 'assets/img/brand/prologic-academy-logo.png';
  }
}
