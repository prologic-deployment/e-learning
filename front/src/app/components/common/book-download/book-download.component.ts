import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false,
    selector: 'app-book-download',
    templateUrl: './book-download.component.html',
    styleUrls: ['./book-download.component.scss']
})
export class BookDownloadComponent implements OnInit {

    constructor() { }

    ngOnInit(): void {}

}