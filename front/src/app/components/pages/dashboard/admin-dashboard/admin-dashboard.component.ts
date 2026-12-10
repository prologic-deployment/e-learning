import { ChangeDetectorRef, Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { StatsService } from '../../../../services/stats.service';
import { AuthService } from '../../../../services/auth.service';
import { CourseService } from '../../../../services/course.service';
import { UserService } from '../../../../services/user.service';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../../environments/environment';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { CATEGORY_NAMES, COURSE_CATEGORIES } from '../../../../shared/categories';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-admin-dashboard',
  templateUrl: './admin-dashboard.component.html',
  styleUrls: ['./admin-dashboard.component.scss']
})
export class AdminDashboardComponent implements OnInit {

  activeTab: string = 'stats';
  currentUser: any;
  apiUrl = environment.apiUrl;
  backendUrl = environment.backendUrl; // public assets (avatars)

  stats: any = null;
  statsLoading = true;
  statsError = '';

  users: any[] = [];
  usersLoading = false;
  usersError = '';
  usersFilter: 'active' | 'deleted' | 'all' = 'active';
  showCreateAdmin = false;
  newAdmin = { firstname: '', lastname: '', email: '' };
  createAdminLoading = false;
  createAdminSuccess = '';
  createAdminError = '';

  courses: any[] = [];
  coursesLoading = false;
  coursesError = '';
  searchQuery = '';

  newCourse = {
    title: '', description: '', tags: '',
    price: 0, category: '', subCategory: ''
  };
  createCourseLoading = false;
  createCourseSuccess = '';
  createCourseError = '';
  createdCourse: any = null;

  showCustomCategory = false;
  customCategoryInput = '';
  customSubCategoryInput = '';

  categories = [...CATEGORY_NAMES];

  subCategories: { [key: string]: string[] } = Object.fromEntries(
    COURSE_CATEGORIES.map(c => [c.name, [...c.subcategories]])
  );

  get currentSubCategories(): string[] {
    if (!this.newCourse.category) return [];
    return this.subCategories[this.newCourse.category] || [];
  }

  addCustomCategory(): void {
    const cat = this.customCategoryInput.trim();
    if (!cat) return;
    if (!this.categories.includes(cat)) {
      this.categories.push(cat);
      this.subCategories[cat] = [];
    }
    this.newCourse.category = cat;
    this.newCourse.subCategory = '';
    this.customCategoryInput = '';
    this.showCustomCategory = false;
  }

  addCustomSubCategory(): void {
    const sub = this.customSubCategoryInput.trim();
    if (!sub || !this.newCourse.category) return;
    if (!this.subCategories[this.newCourse.category]) {
      this.subCategories[this.newCourse.category] = [];
    }
    if (!this.subCategories[this.newCourse.category].includes(sub)) {
      this.subCategories[this.newCourse.category].push(sub);
    }
    this.newCourse.subCategory = sub;
    this.customSubCategoryInput = '';
  }

  onCategoryChange(): void {
    this.newCourse.subCategory = '';
    this.customSubCategoryInput = '';
    this.showCustomCategory = false;
  }

  newLesson = { title: '', content: '' };
  lessonFile: File | null = null;
  lessonLoading = false;
  lessonSuccess = '';
  lessonError = '';
  lessons: any[] = [];

  // ✅ Quiz 1
  showQuizForm = false;
  selectedLessonId = '';
  newQuiz = {
    noteMinimale: 70,
    questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
  };
  quizLoading = false;
  quizSuccess = '';
  quizError = '';

  // ✅ Quiz 2
  showQuizForm2 = false;
  selectedLessonId2 = '';
  newQuiz2 = {
    noteMinimale: 70,
    questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
  };
  quizLoading2 = false;
  quizSuccess2 = '';
  quizError2 = '';

  // ✅ Final Exam
  showFinalExamForm = false;
  newFinalExam = {
    noteMinimale: 70,
    maxAttempts: 3,
    timeLimit: 0,   // minutes — 0 = no timer
    questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
  };
  finalExamLoading = false;
  finalExamSuccess = '';
  finalExamError = '';

  assignUserId = '';
  assignUserSuccess = '';
  assignUserError = '';
  assignUserLoading = false;

  newStaff = {
    firstname: '', lastname: '', email: '',
    password: '', dateOfBirth: '', role: 'trainer'
  };
  createStaffLoading = false;
  createStaffSuccess = '';
  createStaffError = '';

  reviews: any[] = [];
  reviewsLoading = false;
  reviewsError = '';
  reviewFilter = 'all';

  quizResults: any[] = [];
  quizResultsLoading = false;
  quizResultsFilter = 'all';

  // ✅ Trainer sign-up requests (self-registered trainers start locked)
  trainerRequests: any[] = [];
  trainerRequestsLoading = false;
  trainerRequestsError = '';
  trainerRequestsFilter: 'pending' | 'rejected' = 'pending';
  pendingTrainerCount = 0;
  trainerActionId = '';
  trainerActionMessage = '';

  // ✅ Self-service profile (same edit every role gets on its dashboard)
  profile: any = null;
  profileLoading = false;
  profileData = { firstname: '', lastname: '', phone: '', address: '' };
  profileUpdateLoading = false;
  profileUpdateSuccess = '';
  profileUpdateError = '';
  selectedAvatar: File | null = null;
  avatarPreview: string | null = null;

  // Password (same self-service change as the learner/trainer dashboards)
  passwordData = { currentPassword: '', newPassword: '', confirmPassword: '' };
  passwordLoading = false;
  passwordSuccess = '';
  passwordError = '';

  constructor(
    private statsService: StatsService,
    private authService: AuthService,
    private courseService: CourseService,
    private userService: UserService,
    private router: Router,
    private http: HttpClient,
    private route: ActivatedRoute,
    private cdr: ChangeDetectorRef
  ) {}

  /** ✅ Angular 22 is OnPush + zoneless: repaint after async responses */
  private sync(): void {
    try { this.cdr.detectChanges(); } catch { /* view already destroyed */ }
  }

  ngOnInit(): void {
    this.currentUser = this.authService.getCurrentUser();
    this.loadStats();
    this.loadTrainerRequests();   // also feeds the badge on the tab
    this.route.queryParams.subscribe(params => {
      if (params['tab']) this.setTab(params['tab']);
    });
  }

  setTab(tab: string): void {
    this.activeTab = tab;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });

    if (tab === 'users' && this.users.length === 0) this.loadUsers();
    if (tab === 'courses' && this.courses.length === 0) this.loadCourses();

    // ✅ Fix archived
    if (tab === 'archived') this.loadArchivedCourses();

    if (tab === 'assign') {
      if (this.users.length === 0) this.loadUsers();
    }

    if (tab === 'reviews') this.loadReviews();
    if (tab === 'quiz-results') this.loadQuizResults();
    if (tab === 'trainers') this.loadTrainerRequests();
    if (tab === 'profile' && !this.profile) this.loadProfile();

    // ✅ clearCourseForm seulement si on quitte create
    if (tab !== 'create' && this.activeTab !== 'create') {
      this.clearCourseForm();
    }
  }

  clearCourseForm(): void {
    this.newCourse = { title: '', description: '', tags: '', price: 0, category: '', subCategory: '' };
    this.createCourseSuccess = '';
    this.createCourseError = '';
    this.newLesson = { title: '', content: '' };
    this.lessonFile = null;
    this.lessonSuccess = '';
    this.lessonError = '';
    // Quiz 1
    this.showQuizForm = false;
    this.quizSuccess = '';
    this.quizError = '';
    this.newQuiz = {
      noteMinimale: 70,
      questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
    };
    // Quiz 2
    this.showQuizForm2 = false;
    this.quizSuccess2 = '';
    this.quizError2 = '';
    this.newQuiz2 = {
      noteMinimale: 70,
      questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
    };
    // Final Exam
    this.showFinalExamForm = false;
    this.finalExamSuccess = '';
    this.finalExamError = '';
            this.newFinalExam = {
          noteMinimale: 70,
          maxAttempts: 3,
          timeLimit: 0,
          questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
        };
    this.showCustomCategory = false;
    this.customCategoryInput = '';
    this.customSubCategoryInput = '';
  }

  // ---------- Profile (admin edits their own account) ----------
  loadProfile(): void {
    this.profileLoading = true;
    this.http.get<any>(`${this.apiUrl}/profile`).subscribe({
      next: (data) => {
        this.profile = data;
        this.profileData = {
          firstname: data.user?.firstname || '',
          lastname: data.user?.lastname || '',
          phone: data.user?.phone || '',
          address: data.user?.address || ''
        };
        this.profileLoading = false;
        this.sync();
      },
      error: (err) => {
        this.profileUpdateError = err.error?.message || 'Impossible de charger le profil';
        this.profileLoading = false;
        this.sync();
      }
    });
  }

  updateProfile(): void {
    this.profileUpdateLoading = true;
    this.profileUpdateError = '';
    this.profileUpdateSuccess = '';
    this.http.put(`${this.apiUrl}/profile/update`, this.profileData).subscribe({
      next: () => {
        this.profileUpdateLoading = false;
        this.profileUpdateSuccess = 'Profil mis à jour';
        this.authService.updateCurrentUser({
          firstname: this.profileData.firstname,
          lastname: this.profileData.lastname
        });
        this.loadProfile();
        setTimeout(() => { this.profileUpdateSuccess = ''; this.sync(); }, 3000);
      },
      error: (err) => {
        this.profileUpdateLoading = false;
        this.profileUpdateError = err.error?.message || 'Erreur lors de la mise à jour';
        this.sync();
      }
    });
  }

  onAvatarSelected(event: any): void {
    const file = event.target.files?.[0];
    if (!file) return;
    this.selectedAvatar = file;
    const reader = new FileReader();
    reader.onload = (e: any) => { this.avatarPreview = e.target.result; this.sync(); };
    reader.readAsDataURL(file);
  }

  updateAvatar(): void {
    if (!this.selectedAvatar) return;
    const formData = new FormData();
    formData.append('avatar', this.selectedAvatar);
    this.http.put(`${this.apiUrl}/profile/avatar`, formData).subscribe({
      next: (res: any) => {
        this.authService.updateCurrentUser({ avatar: res.user?.avatar });
        this.profileUpdateSuccess = 'Photo mise à jour';
        this.loadProfile();
        this.selectedAvatar = null;
        this.avatarPreview = null;
        setTimeout(() => { this.profileUpdateSuccess = ''; this.sync(); }, 3000);
      },
      error: (err) => {
        this.profileUpdateError = err.error?.message || "Erreur lors de l'envoi de la photo";
        this.sync();
      }
    });
  }

  changePassword(): void {
    if (!this.passwordData.currentPassword || !this.passwordData.newPassword) {
      this.passwordError = 'Veuillez remplir tous les champs';
      return;
    }
    if (this.passwordData.newPassword !== this.passwordData.confirmPassword) {
      this.passwordError = 'Les mots de passe ne correspondent pas';
      return;
    }
    this.passwordLoading = true;
    this.passwordError = '';
    this.passwordSuccess = '';
    this.http.put(`${this.apiUrl}/auth/change-password`, {
      currentPassword: this.passwordData.currentPassword,
      newPassword: this.passwordData.newPassword
    }).subscribe({
      next: () => {
        this.passwordLoading = false;
        this.passwordSuccess = 'Mot de passe modifié';
        this.passwordData = { currentPassword: '', newPassword: '', confirmPassword: '' };
        this.sync();
        setTimeout(() => { this.passwordSuccess = ''; this.sync(); }, 3000);
      },
      error: (err) => {
        this.passwordLoading = false;
        this.passwordError = err.error?.message || 'Erreur lors du changement de mot de passe';
        this.sync();
      }
    });
  }

  // ---------- Trainer requests ----------
  loadTrainerRequests(): void {
    this.trainerRequestsLoading = true;
    this.trainerRequestsError = '';
    this.http.get<any>(`${this.apiUrl}/admin/trainer-requests`, { params: { status: this.trainerRequestsFilter } })
      .subscribe({
        next: (d) => {
          this.trainerRequests = d.requests || [];
          this.pendingTrainerCount = d.pendingCount || 0;
          this.trainerRequestsLoading = false;
        },
        error: (err) => {
          this.trainerRequestsError = err.error?.message || 'Could not load trainer requests';
          this.trainerRequestsLoading = false;
        }
      });
  }

  setTrainerFilter(f: 'pending' | 'rejected'): void {
    this.trainerRequestsFilter = f;
    this.loadTrainerRequests();
  }

  decideTrainer(req: any, decision: 'approve' | 'reject'): void {
    if (decision === 'reject' && !confirm(`Reject the trainer request of ${req.firstname} ${req.lastname}?`)) return;
    this.trainerActionId = req._id;
    this.trainerActionMessage = '';
    this.http.patch<any>(`${this.apiUrl}/admin/trainer-requests/${req._id}/${decision}`, {}).subscribe({
      next: (res) => {
        this.trainerActionId = '';
        this.trainerActionMessage = `${req.firstname} ${req.lastname}: ${res.message}`;
        this.loadTrainerRequests();
        if (decision === 'approve') { this.users = []; this.loadStats(); }   // refresh lists that count trainers
        setTimeout(() => this.trainerActionMessage = '', 5000);
      },
      error: (err) => {
        this.trainerActionId = '';
        this.trainerRequestsError = err.error?.message || 'Action failed';
      }
    });
  }

  loadStats(): void {
    this.statsLoading = true;
    this.statsService.getAdminStats().subscribe({
      next: (data) => { this.stats = data; this.statsLoading = false; },
      error: (err) => { this.statsError = err.error?.message || 'Error'; this.statsLoading = false; }
    });
  }

  loadUsers(): void {
    this.usersLoading = true;
    this.userService.getAllUsers().subscribe({
      next: (data) => { this.users = data; this.usersLoading = false; },
      error: (err) => { this.usersError = err.error?.message || 'Error'; this.usersLoading = false; }
    });
  }

  // ✅ Soft-deleted accounts stay in the list (badged "Supprimé") and are
  // filtered out of the default view.
  get visibleUsers(): any[] {
    if (this.usersFilter === 'deleted') return this.users.filter(u => !!u.deletedAt);
    if (this.usersFilter === 'all') return this.users;
    return this.users.filter(u => !u.deletedAt);
  }

  changeRole(userId: string, role: string): void {
    this.userService.updateUserRole(userId, role).subscribe({
      next: () => { this.loadUsers(); },
      error: (err) => alert(err.error?.message || 'Error changing role')
    });
  }

  createAdmin(): void {
    if (!this.newAdmin.firstname || !this.newAdmin.lastname || !this.newAdmin.email) {
      this.createAdminError = 'All fields are required';
      return;
    }
    this.createAdminLoading = true;
    this.createAdminError = '';
    this.createAdminSuccess = '';
    this.userService.createAdmin(this.newAdmin).subscribe({
      next: (res) => {
        this.createAdminSuccess = res.message || 'Admin account created; credentials sent by email';
        this.newAdmin = { firstname: '', lastname: '', email: '' };
        this.createAdminLoading = false;
        this.loadUsers();
      },
      error: (err) => {
        this.createAdminError = err.error?.message || 'Could not create admin';
        this.createAdminLoading = false;
      }
    });
  }

  deleteUser(userId: string): void {
    if (confirm('Supprimer cet utilisateur ? Le compte sera désactivé et conservé dans les comptes supprimés.')) {
      this.userService.deleteUser(userId).subscribe({
        next: () => { this.loadUsers(); },
        error: (err) => alert(err.error?.message || 'Error deleting user')
      });
    }
  }

  restoreUser(userId: string): void {
    if (confirm('Restaurer cet utilisateur ? Le compte sera réactivé.')) {
      this.userService.restoreUser(userId).subscribe({
        next: () => { this.loadUsers(); },
        error: (err) => alert(err.error?.message || 'Error restoring user')
      });
    }
  }

  // ✅ Back-office list: all courses incl. PENDING ones (the public catalogue
  // endpoint only returns approved courses, so pending ones never showed here)
  loadCourses(): void {
    this.coursesLoading = true;
    this.coursesError = '';
    this.courseService.getManagedCourses().subscribe({
      next: (data) => { this.courses = data.courses; this.coursesLoading = false; this.sync(); },
      error: (err) => { this.coursesError = err.error?.message || 'Error'; this.coursesLoading = false; this.sync(); }
    });
  }

  searchCourses(): void {
    this.coursesLoading = true;
    this.courseService.getManagedCourses(this.searchQuery).subscribe({
      next: (data) => { this.courses = data.courses; this.coursesLoading = false; this.sync(); },
      error: (err) => { this.coursesError = err.error?.message || 'Error'; this.coursesLoading = false; this.sync(); }
    });
  }

  // ✅ Prix fixé par l'admin au moment de l'approbation (le formateur ne le
  // choisit plus) : la valeur saisie dans la ligne est envoyée avec l'approbation.
  pendingPrices: { [courseId: string]: number | null } = {};

  approveCourse(course: any): void {
    const typed = this.pendingPrices[course._id];
    const price = (typed === undefined || typed === null || (typed as any) === '')
      ? Number(course.price) || 0
      : Number(typed);

    if (!Number.isFinite(price) || price < 0) {
      alert('Enter a valid price before approving (0 = free).');
      return;
    }

    this.courseService.approveCourse(course._id, price).subscribe({
      next: () => { delete this.pendingPrices[course._id]; this.loadCourses(); },
      error: (err) => alert(err.error?.message || 'Error approving course')
    });
  }

  deleteCourse(courseId: string): void {
    if (confirm('Delete this course? It will be moved to the Archived tab and can be restored later.')) {
      this.courseService.deleteCourse(courseId).subscribe({
        next: () => { this.loadCourses(); this.loadArchivedCourses(); },
        error: (err) => alert(err.error?.message || 'Error deleting course')
      });
    }
  }

  createCourse(): void {
    this.createCourseLoading = true;
    this.createCourseError = '';
    this.createCourseSuccess = '';
    const body = {
      title: this.newCourse.title,
      description: this.newCourse.description,
      tags: this.newCourse.tags,
      price: this.newCourse.price,
      category: this.newCourse.category,
      subCategory: this.newCourse.subCategory
    };
    this.http.post(`${this.apiUrl}/courses`, body).subscribe({
      next: (data: any) => {
        this.createCourseLoading = false;
        this.createCourseSuccess = 'Course created ! Now add lessons ';
        this.createdCourse = data.course;
        this.loadLessons(data.course._id);
      },
      error: (err) => {
        this.createCourseLoading = false;
        this.createCourseError = err.error?.message || 'Error creating course';
      }
    });
  }

  editExistingCourse(course: any): void {
    this.createCourseSuccess = '';
    this.createCourseError = '';
    this.createdCourse = course;
    this.newCourse = {
      title: course.title || '',
      description: course.description || '',
      tags: Array.isArray(course.tags) ? course.tags.join(', ') : course.tags || '',
      price: course.price || 0,
      category: course.category || '',
      subCategory: course.subCategory || ''
    };
    this.loadLessons(course._id);
    this.setTab('create');
  }

  updateCourse(): void {
    this.createCourseLoading = true;
    this.createCourseError = '';
    this.createCourseSuccess = '';
    const body = {
      title: this.newCourse.title,
      description: this.newCourse.description,
      tags: this.newCourse.tags,
      price: this.newCourse.price,
      category: this.newCourse.category,
      subCategory: this.newCourse.subCategory
    };
    this.http.put(`${this.apiUrl}/courses/${this.createdCourse._id}`, body).subscribe({
      next: (data: any) => {
        this.createCourseLoading = false;
        this.createCourseSuccess = 'Course updated successfully ! ';
        this.createdCourse = { ...this.createdCourse, ...body };
        setTimeout(() => this.createCourseSuccess = '', 3000);
      },
      error: (err) => {
        this.createCourseLoading = false;
        this.createCourseError = err.error?.message || 'Error updating course';
      }
    });
  }

  onLessonFileSelected(event: any): void {
    this.lessonFile = event.target.files[0];
  }

  loadLessons(courseId: string): void {
    this.http.get(`${this.apiUrl}/lessons/course/${courseId}`).subscribe({
      next: (data: any) => { this.lessons = data; this.sync(); },
      error: () => {}
    });
  }

  addLesson(): void {
    if (!this.createdCourse) return;
    this.lessonLoading = true;
    this.lessonError = '';
    this.lessonSuccess = '';
    const formData = new FormData();
    formData.append('title', this.newLesson.title);
    formData.append('content', this.newLesson.content);
    if (this.lessonFile) formData.append('contentFile', this.lessonFile);
    this.http.post(`${this.apiUrl}/lessons/course/${this.createdCourse._id}`, formData).subscribe({
      next: () => {
        this.lessonLoading = false;
        this.lessonSuccess = 'Lesson added ! ';
        this.newLesson = { title: '', content: '' };
        this.lessonFile = null;
        this.loadLessons(this.createdCourse._id);
        setTimeout(() => this.lessonSuccess = '', 3000);
      },
      error: (err) => {
        this.lessonLoading = false;
        this.lessonError = err.error?.message || 'Error adding lesson';
      }
    });
  }

  deleteLesson(lessonId: string): void {
    this.http.delete(`${this.apiUrl}/lessons/${lessonId}`).subscribe({
      next: () => { this.loadLessons(this.createdCourse._id); },
      error: () => {}
    });
  }

  // ✅ Quiz 1
  openQuizForm(lessonId: string): void {
    this.selectedLessonId = lessonId;
    this.showQuizForm = true;
    this.showQuizForm2 = false;
    this.showFinalExamForm = false;
    this.newQuiz = {
      noteMinimale: 70,
      questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
    };
    this.quizSuccess = '';
    this.quizError = '';
  }

  addQuizQuestion(): void {
    this.newQuiz.questions.push({ texte: '', options: ['', '', '', ''], correctAnswer: 0 });
  }

  removeQuizQuestion(index: number): void {
    this.newQuiz.questions.splice(index, 1);
  }

  saveQuiz(): void {
    this.quizError = '';
    this.quizSuccess = '';

    const emptyQuestion = this.newQuiz.questions.find(q => !q.texte.trim());
    if (emptyQuestion) {
      this.quizError = 'Please fill in all question texts !';
      return;
    }
    for (const q of this.newQuiz.questions) {
      const filledOptions = q.options.filter(opt => opt.trim() !== '');
      if (filledOptions.length < 2) {
        this.quizError = 'Each question must have at least 2 answer options !';
        return;
      }
    }

    this.quizLoading = true;
    this.http.post(`${this.apiUrl}/quiz/lesson/${this.selectedLessonId}`, this.newQuiz).subscribe({
      next: () => {
        this.quizLoading = false;
        this.quizSuccess = 'Quiz 1 saved ! ';
        this.showQuizForm = false;
        this.newQuiz = {
          noteMinimale: 70,
          questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
        };
        this.loadLessons(this.createdCourse._id);
        setTimeout(() => this.quizSuccess = '', 3000);
      },
      error: (err) => {
        this.quizLoading = false;
        this.quizError = err.error?.message || 'Error saving quiz';
      }
    });
  }

  // ✅ Quiz 2
  openQuizForm2(lessonId: string): void {
    this.selectedLessonId2 = lessonId;
    this.showQuizForm2 = true;
    this.showQuizForm = false;
    this.showFinalExamForm = false;
    this.newQuiz2 = {
      noteMinimale: 70,
      questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
    };
    this.quizSuccess2 = '';
    this.quizError2 = '';
  }

  addQuizQuestion2(): void {
    this.newQuiz2.questions.push({ texte: '', options: ['', '', '', ''], correctAnswer: 0 });
  }

  removeQuizQuestion2(index: number): void {
    this.newQuiz2.questions.splice(index, 1);
  }

  saveQuiz2(): void {
    this.quizError2 = '';
    this.quizSuccess2 = '';

    const emptyQuestion = this.newQuiz2.questions.find(q => !q.texte.trim());
    if (emptyQuestion) {
      this.quizError2 = 'Please fill in all question texts !';
      return;
    }
    for (const q of this.newQuiz2.questions) {
      const filledOptions = q.options.filter(opt => opt.trim() !== '');
      if (filledOptions.length < 2) {
        this.quizError2 = 'Each question must have at least 2 answer options !';
        return;
      }
    }

    this.quizLoading2 = true;
    this.http.post(`${this.apiUrl}/quiz/lesson/${this.selectedLessonId2}/quiz2`, this.newQuiz2).subscribe({
      next: () => {
        this.quizLoading2 = false;
        this.quizSuccess2 = 'Quiz 2 saved ! ';
        this.showQuizForm2 = false;
        this.newQuiz2 = {
          noteMinimale: 70,
          questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
        };
        this.loadLessons(this.createdCourse._id);
        setTimeout(() => this.quizSuccess2 = '', 3000);
      },
      error: (err) => {
        this.quizLoading2 = false;
        this.quizError2 = err.error?.message || 'Error saving quiz 2';
      }
    });
  }

  // ✅ Final Exam
  openFinalExamForm(): void {
    this.showFinalExamForm = true;
    this.showQuizForm = false;
    this.showQuizForm2 = false;
    this.newFinalExam = {
      noteMinimale: 70,
      maxAttempts: Number(this.newFinalExam?.maxAttempts) || 3,
      timeLimit: Number(this.newFinalExam?.timeLimit) || 0,
      questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
    };
    this.finalExamSuccess = '';
    this.finalExamError = '';
  }

  addFinalExamQuestion(): void {
    this.newFinalExam.questions.push({ texte: '', options: ['', '', '', ''], correctAnswer: 0 });
  }

  removeFinalExamQuestion(index: number): void {
    this.newFinalExam.questions.splice(index, 1);
  }

  saveFinalExam(): void {
    this.finalExamError = '';
    this.finalExamSuccess = '';

    const emptyQuestion = this.newFinalExam.questions.find(q => !q.texte.trim());
    if (emptyQuestion) {
      this.finalExamError = 'Please fill in all question texts !';
      return;
    }
    for (const q of this.newFinalExam.questions) {
      const filledOptions = q.options.filter(opt => opt.trim() !== '');
      if (filledOptions.length < 2) {
        this.finalExamError = 'Each question must have at least 2 answer options !';
        return;
      }
    }

    this.finalExamLoading = true;
    this.http.post(`${this.apiUrl}/quiz/final/${this.createdCourse._id}`, this.newFinalExam).subscribe({
      next: () => {
        this.finalExamLoading = false;
        this.finalExamSuccess = 'Final exam saved ! ';
        this.showFinalExamForm = false;
        this.newFinalExam = {
          noteMinimale: 70,
          maxAttempts: 3,
          timeLimit: 0,
          questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
        };
        this.sync();
        setTimeout(() => this.finalExamSuccess = '', 3000);
      },
      error: (err) => {
        this.finalExamLoading = false;
        this.finalExamError = err.error?.message || 'Error saving final exam';
        this.sync();
      }
    });
  }

  loadReviews(): void {
    this.reviewsLoading = true;
    this.reviewsError = '';
    this.http.get(`${this.apiUrl}/reviews/all`).subscribe({
      next: (data: any) => {
        this.reviews = data.reviews || data || [];
        this.reviewsLoading = false;
      },
      error: (err) => {
        this.reviewsError = err.error?.message || 'Error loading reviews';
        this.reviewsLoading = false;
      }
    });
  }

  get filteredReviews(): any[] {
    if (this.reviewFilter === 'pending') return this.reviews.filter(r => !r.isApproved);
    if (this.reviewFilter === 'approved') return this.reviews.filter(r => r.isApproved);
    return this.reviews;
  }

  get pendingReviewsCount(): number {
    return this.reviews.filter(r => !r.isApproved).length;
  }

  approveReview(reviewId: string): void {
    this.http.patch(`${this.apiUrl}/reviews/${reviewId}/approve`, {}).subscribe({
      next: () => { this.loadReviews(); },
      error: (err) => alert(err.error?.message || 'Error approving review')
    });
  }

  rejectReview(reviewId: string): void {
    if (!confirm('Reject and delete this review ?')) return;
    this.http.patch(`${this.apiUrl}/reviews/${reviewId}/reject`, {}).subscribe({
      next: () => { this.loadReviews(); },
      error: (err) => alert(err.error?.message || 'Error rejecting review')
    });
  }

  deleteReview(reviewId: string): void {
    if (!confirm('Delete this review ?')) return;
    this.http.delete(`${this.apiUrl}/reviews/${reviewId}`).subscribe({
      next: () => { this.loadReviews(); },
      error: (err) => alert(err.error?.message || 'Error deleting review')
    });
  }

  getStars(rating: number): string {
    return '★'.repeat(Math.round(rating));
  }

  loadQuizResults(): void {
    this.quizResultsLoading = true;
    this.http.get(`${this.apiUrl}/quiz/results/all`).subscribe({
      next: (data: any) => {
        this.quizResults = data.results || [];
        this.quizResultsLoading = false;
      },
      error: () => { this.quizResultsLoading = false; }
    });
  }

  get filteredQuizResults(): any[] {
    if (this.quizResultsFilter === 'passed') return this.quizResults.filter(r => r.passed);
    if (this.quizResultsFilter === 'failed') return this.quizResults.filter(r => !r.passed);
    return this.quizResults;
  }

  get passedCount(): number { return this.quizResults.filter(r => r.passed).length; }
  get failedCount(): number { return this.quizResults.filter(r => !r.passed).length; }

  exportPDF(): void {
    const doc = new jsPDF();
    doc.setFontSize(20); doc.setTextColor(44, 62, 80);
    doc.text('Platform Activity Report', 14, 20);
    doc.setFontSize(12); doc.setTextColor(100);
    doc.text(`Date: ${new Date().toLocaleDateString('fr-FR')}`, 14, 30);
    doc.setFontSize(14); doc.setTextColor(44, 62, 80);
    doc.text('Overview', 14, 45);
    autoTable(doc, {
      startY: 50,
      head: [['Metric', 'Value']],
      body: [
        ['Total Users', this.stats.overview.totalUsers],
        ['Total Trainers', this.stats.overview.totalTrainers],
        ['Total Courses', this.stats.overview.totalCourses],
        ['Approved Courses', this.stats.overview.approvedCourses],
        ['Pending Courses', this.stats.overview.pendingCourses],
        ['Total Enrollments', this.stats.overview.totalEnrollments],
        ['Completion Rate', `${this.stats.overview.completionRate}%`],
        ['Total Revenue', `${this.stats.overview.totalRevenue} TND`],
        ['Certificates Delivered', this.stats.overview.totalCertificates],
      ],
      theme: 'grid', headStyles: { fillColor: [44, 62, 80] }
    });
    const finalY = (doc as any).lastAutoTable.finalY + 10;
    doc.setFontSize(14); doc.text('Top Courses', 14, finalY);
    autoTable(doc, {
      startY: finalY + 5,
      head: [['Course', 'Enrollments']],
      body: this.stats.topCourses.map((c: any) => [c.courseTitle, c.enrollments]),
      theme: 'striped', headStyles: { fillColor: [52, 152, 219] }
    });
    doc.save(`activity_report_${new Date().toISOString().split('T')[0]}.pdf`);
  }

  exportExcel(): void {
    const overviewData = [
      ['Metric', 'Value'],
      ['Total Users', this.stats.overview.totalUsers],
      ['Total Trainers', this.stats.overview.totalTrainers],
      ['Total Courses', this.stats.overview.totalCourses],
      ['Approved Courses', this.stats.overview.approvedCourses],
      ['Pending Courses', this.stats.overview.pendingCourses],
      ['Total Enrollments', this.stats.overview.totalEnrollments],
      ['Completion Rate', `${this.stats.overview.completionRate}%`],
      ['Total Revenue', `${this.stats.overview.totalRevenue} TND`],
      ['Certificates', this.stats.overview.totalCertificates],
    ];
    const coursesData = [
      ['Course', 'Enrollments'],
      ...this.stats.topCourses.map((c: any) => [c.courseTitle, c.enrollments])
    ];
    const usersData = [
      ['First Name', 'Last Name', 'Email', 'Role'],
      ...this.users.map(u => [u.firstname, u.lastname, u.email, u.role])
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(overviewData), 'Overview');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(coursesData), 'Top Courses');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(usersData), 'Users');
    XLSX.writeFile(wb, `activity_report_${new Date().toISOString().split('T')[0]}.xlsx`);
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/profile-authentication']);
  }

  trackByIndex(index: number): number {
  return index;
  }


    // ✅ Edit Quiz 1
  editQuiz(lesson: any): void {
    this.selectedLessonId = lesson._id;
    this.showQuizForm = true;
    this.showQuizForm2 = false;
    this.showFinalExamForm = false;
    // ✅ Pré-remplir avec les données existantes
    this.newQuiz = {
      noteMinimale: lesson.quiz.noteMinimale || 70,
      questions: lesson.quiz.questions.map((q: any) => ({
        texte: q.texte,
        options: [...q.options],
        correctAnswer: q.correctAnswer
      }))
    };
    this.quizSuccess = '';
    this.quizError = '';
  }

  // ✅ Delete Quiz 1
  deleteQuiz(lessonId: string): void {
    if (!confirm('Delete Quiz 1 from this lesson ?')) return;
    this.http.delete(`${this.apiUrl}/quiz/lesson/${lessonId}/delete`).subscribe({
      next: () => {
        this.loadLessons(this.createdCourse._id);
      },
      error: (err) => alert(err.error?.message || 'Error deleting quiz')
    });
  }

  // ✅ Edit Quiz 2
  editQuiz2(lesson: any): void {
    this.selectedLessonId2 = lesson._id;
    this.showQuizForm2 = true;
    this.showQuizForm = false;
    this.showFinalExamForm = false;
    // ✅ Pré-remplir avec les données existantes
    this.newQuiz2 = {
      noteMinimale: lesson.quiz2.noteMinimale || 70,
      questions: lesson.quiz2.questions.map((q: any) => ({
        texte: q.texte,
        options: [...q.options],
        correctAnswer: q.correctAnswer
      }))
    };
    this.quizSuccess2 = '';
    this.quizError2 = '';
  }

  // ✅ Delete Quiz 2
  deleteQuiz2(lessonId: string): void {
    if (!confirm('Delete Quiz 2 from this lesson ?')) return;
    this.http.delete(`${this.apiUrl}/quiz/lesson/${lessonId}/quiz2/delete`).subscribe({
      next: () => {
        this.loadLessons(this.createdCourse._id);
      },
      error: (err) => alert(err.error?.message || 'Error deleting quiz 2')
    });
  }

  // ✅ Edit Final Exam
  editFinalExam(): void {
    this.showFinalExamForm = true;
    this.showQuizForm = false;
    this.showQuizForm2 = false;
    // ✅ Pré-remplir avec les données existantes
    this.http.get(`${this.apiUrl}/courses/${this.createdCourse._id}`).subscribe({
      next: (data: any) => {
        const exam = data.course?.finalExam || data.finalExam;
        if (exam?.questions?.length) {
          this.newFinalExam = {
            noteMinimale: exam.noteMinimale || 70,
            maxAttempts: Number(exam.maxAttempts) || 3,
            timeLimit: Number(exam.timeLimit) || 0,
            questions: exam.questions.map((q: any) => ({
              texte: q.texte,
              options: [...q.options],
              correctAnswer: q.correctAnswer
            }))
          };
        }
        this.sync();
      },
      error: () => { this.sync(); }
    });
    this.finalExamSuccess = '';
    this.finalExamError = '';
  }

  // ✅ Delete Final Exam
  deleteFinalExam(): void {
    if (!confirm('Delete Final Exam from this course ?')) return;
    this.http.delete(`${this.apiUrl}/quiz/final/${this.createdCourse._id}/delete`).subscribe({
      next: () => {
        this.loadLessons(this.createdCourse._id);
      },
      error: (err) => alert(err.error?.message || 'Error deleting final exam')
    });
  }


  // ✅ Cours archivés
  archivedCourses: any[] = [];

  // ✅ Archiver un cours (au lieu de supprimer)
  archiveCourse(course: any): void {
    if (!confirm(`Archiver le cours "${course.title}" ? Les utilisateurs inscrits perdront l'accès.`)) return;

    this.courseService.archiveCourse(course._id).subscribe({
      next: () => {
        // ✅ Retirer de la liste active
        this.courses = this.courses.filter(c => c._id !== course._id);
        // ✅ Ajouter à la liste archivée
        this.archivedCourses.unshift({
          ...course,
          isArchived: true,
          archivedAt: new Date()
        });
        this.sync();
      },
      error: (err) => alert(err.error?.message || 'Error archiving course')
    });
  }

  // ✅ Restaurer un cours archivé
  restoreCourse(courseId: string): void {
    const course = this.archivedCourses.find(c => c._id === courseId);
    if (!confirm(`Restaurer le cours "${course?.title || ''}" ?`)) return;
    this.courseService.restoreCourse(courseId).subscribe({
      next: () => {
        if (course) {
          this.archivedCourses = this.archivedCourses.filter(c => c._id !== courseId);
          this.courses.unshift({ ...course, isArchived: false });
        } else {
          this.loadArchivedCourses();
          this.loadCourses();
        }
        this.sync();
      },
      error: (err) => alert(err.error?.message || 'Error restoring course')
    });
  }

  loadArchivedCourses(): void {
    this.http.get(`${this.apiUrl}/courses/archived`).subscribe({
      next: (data: any) => {
        this.archivedCourses = data.courses || [];
      },
      error: () => {
        // ✅ Si pas de route backend encore — utilise la liste locale
        console.log('Archived courses loaded locally');
      }
    });
  }


}