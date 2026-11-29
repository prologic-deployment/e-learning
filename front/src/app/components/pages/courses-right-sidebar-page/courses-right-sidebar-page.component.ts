import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-courses-right-sidebar-page',
  templateUrl: './courses-right-sidebar-page.component.html',
  styleUrls: ['./courses-right-sidebar-page.component.scss']
})
export class CoursesRightSidebarPageComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
