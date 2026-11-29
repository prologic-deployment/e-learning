import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false,
    selector: 'app-footer',
    templateUrl: './footer.component.html',
    styleUrls: ['./footer.component.scss']
})
export class FooterComponent implements OnInit {

    constructor(
        public router: Router
    ) { }

    ngOnInit(): void {}
  currentYear = new Date().getFullYear();

  /** Pages whose footer is dark — the logo switches to its white knockout */
  private readonly darkFooterRoutes = [
    '/vendor-certification-etraining',
    '/distance-learning',
    '/online-education-courses',
    '/online-art-learning'
  ];

  get isDarkFooter(): boolean {
    return this.darkFooterRoutes.includes(this.router.url);
  }
}