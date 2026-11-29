import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-remote-training-demo',
  templateUrl: './remote-training-demo.component.html',
  styleUrls: ['./remote-training-demo.component.scss']
})
export class RemoteTrainingDemoComponent implements OnInit {

  constructor() { }

  ngOnInit(): void {
  }

}
