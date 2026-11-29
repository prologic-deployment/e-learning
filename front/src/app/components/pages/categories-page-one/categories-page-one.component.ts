import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-categories-page-one',
  templateUrl: './categories-page-one.component.html',
  styleUrls: ['./categories-page-one.component.scss']
})
export class CategoriesPageOneComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
