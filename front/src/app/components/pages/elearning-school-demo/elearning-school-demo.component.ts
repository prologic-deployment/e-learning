import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../services/auth.service';
import { categoryColor, categoryIcon } from '../../../shared/categories';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-elearning-school-demo',
  templateUrl: './elearning-school-demo.component.html',
  styleUrls: ['./elearning-school-demo.component.scss']
})
export class ElearningSchoolDemoComponent implements OnInit {

  courses: any[] = [];
  loading = true;
  apiUrl = environment.apiUrl;
  backendUrl = environment.backendUrl;

  constructor(private http: HttpClient, private authService: AuthService) {}

  ngOnInit(): void {
    this.loadCourses();
  }

    isLoggedIn(): boolean {
    return this.authService.isLoggedIn();
  }

  loadCourses(): void {
    this.http.get(`${this.apiUrl}/courses?limit=8&page=1`).subscribe({
      next: (data: any) => {
        this.courses = data.courses || [];
        this.loading = false;
      },
      error: () => { this.loading = false; }
    });
  }

    getCourseImage(category: string): string {
      const images: any = {
        'Development': 'assets/img/courses/courses-img1.jpg',
        'Business': 'assets/img/courses/courses-img2.jpg',
        'Finance': 'assets/img/courses/courses-img3.jpg',
        'IT & Software': 'assets/img/courses/courses-img4.jpg',
        'Design': 'assets/img/courses/courses-img5.jpg',
        'Marketing': 'assets/img/courses/courses-img6.jpg',
        'Data Science': 'assets/img/courses/courses-img7.jpg'
      };
      return images[category] || 'assets/img/courses/courses-img1.jpg';
    }


  getCourseColor(category: string): string {
    return categoryColor(category);
  }

  /** Card artwork: the course's uploaded cover when set, else the category colour */
  courseThumb(course: any): string {
    if (course?.bgImage) {
      // stored as "/uploads/courses/..." — older rows lack the leading slash
      const path = String(course.bgImage);
      const url = this.backendUrl + (path.startsWith('/') ? path : '/' + path);
      return `linear-gradient(rgba(11,13,18,.35), rgba(11,13,18,.6)), url("${url}") center/cover no-repeat`;
    }
    return this.getCourseColor(course?.category);
  }


    getCategoryIcon(category: string): string {
    return categoryIcon(category);
  }


}