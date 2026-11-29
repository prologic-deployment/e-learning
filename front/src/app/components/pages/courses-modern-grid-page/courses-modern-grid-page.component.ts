import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-courses-modern-grid-page',
  templateUrl: './courses-modern-grid-page.component.html',
  styleUrls: ['./courses-modern-grid-page.component.scss']
})
export class CoursesModernGridPageComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
