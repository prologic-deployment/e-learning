import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-development-courses',
  templateUrl: './development-courses.component.html',
  styleUrls: ['./development-courses.component.scss']
})
export class DevelopmentCoursesComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
