import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-courses-started',
  templateUrl: './courses-started.component.html',
  styleUrls: ['./courses-started.component.scss']
})
export class CoursesStartedComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
