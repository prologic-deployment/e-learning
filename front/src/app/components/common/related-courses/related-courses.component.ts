import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-related-courses',
  templateUrl: './related-courses.component.html',
  styleUrls: ['./related-courses.component.scss']
})
export class RelatedCoursesComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
