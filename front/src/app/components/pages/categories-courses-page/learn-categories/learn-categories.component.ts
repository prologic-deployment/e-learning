import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-learn-categories',
  templateUrl: './learn-categories.component.html',
  styleUrls: ['./learn-categories.component.scss']
})
export class LearnCategoriesComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
