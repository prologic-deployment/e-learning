import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-courses-wide-grid-page',
  templateUrl: './courses-wide-grid-page.component.html',
  styleUrls: ['./courses-wide-grid-page.component.scss']
})
export class CoursesWideGridPageComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
