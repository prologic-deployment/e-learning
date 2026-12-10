import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class CourseService {

  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  // Tous les cours
  getAllCourses(filters?: any): Observable<any> {
    let params = new HttpParams();
    if (filters?.search) params = params.set('search', filters.search);
    if (filters?.tag) params = params.set('tag', filters.tag);
    if (filters?.type) params = params.set('type', filters.type);
    if (filters?.page) params = params.set('page', filters.page);
    if (filters?.limit) params = params.set('limit', filters.limit);
    if (filters?.category) params = params.set('category', filters.category); // 
    if (filters?.subCategory) params = params.set('subCategory', filters.subCategory);
    if (filters?.sort) params = params.set('sort', filters.sort);
    return this.http.get(`${this.apiUrl}/courses`, { params });
  }

  // Filter counts for the catalogue sidebar
  getCourseFacets(): Observable<any> {
    return this.http.get(`${this.apiUrl}/courses/facets`);
  }

  // Back-office list (authenticated): admin → every non-archived course,
  // approved AND pending; trainer → own courses. Not paginated.
  getManagedCourses(search?: string): Observable<any> {
    let params = new HttpParams();
    if (search?.trim()) params = params.set('search', search.trim());
    return this.http.get(`${this.apiUrl}/courses/trainer/all`, { params });
  }

  // Détail d'un cours
  getCourseById(id: string): Observable<any> {
    return this.http.get(`${this.apiUrl}/courses/${id}`);
  }

  // Créer un cours
  createCourse(formData: FormData): Observable<any> {
    return this.http.post(`${this.apiUrl}/courses`, formData);
  }

  // Modifier un cours
  updateCourse(id: string, data: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/courses/${id}`, data);
  }

  // Supprimer un cours
  deleteCourse(id: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/courses/${id}`);
  }

  // Restaurer un cours archivé
  restoreCourse(id: string): Observable<any> {
    return this.http.patch(`${this.apiUrl}/courses/${id}/restore`, {});
  }

  // Archiver un cours
  archiveCourse(id: string): Observable<any> {
    return this.http.patch(`${this.apiUrl}/courses/${id}/archive`, {});
  }

  // Approuver un cours — l'admin y fixe le prix (le formateur ne le fait pas)
  approveCourse(id: string, price?: number): Observable<any> {
    const body = typeof price === 'number' ? { price } : {};
    return this.http.put(`${this.apiUrl}/courses/${id}/approve`, body);
  }
}