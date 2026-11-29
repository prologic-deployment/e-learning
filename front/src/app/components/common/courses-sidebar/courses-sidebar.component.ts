import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-courses-sidebar',
  templateUrl: './courses-sidebar.component.html',
  styleUrls: ['./courses-sidebar.component.scss']
})
export class CoursesSidebarComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
