import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-categories-page-two',
  templateUrl: './categories-page-two.component.html',
  styleUrls: ['./categories-page-two.component.scss']
})
export class CategoriesPageTwoComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
