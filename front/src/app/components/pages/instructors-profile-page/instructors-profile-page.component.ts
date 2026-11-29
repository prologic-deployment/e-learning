import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-instructors-profile-page',
  templateUrl: './instructors-profile-page.component.html',
  styleUrls: ['./instructors-profile-page.component.scss']
})
export class InstructorsProfilePageComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
