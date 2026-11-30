import { Injectable } from '@angular/core';
import { CanActivate, Router, ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../services/auth.service';

/**
 * Staff may now BROWSE the storefront (course pages, details, categories…) so
 * trainers and admins can preview their content. Only the homepage still
 * redirects staff to their dashboard.
 *
 * Trainers can also be learners (buy and follow courses), so learner-only
 * areas (cart, checkout, CV, course viewer) stay open to them; admins and
 * managers are still redirected out of those areas.
 */
@Injectable({ providedIn: 'root' })
export class StaffRedirectGuard implements CanActivate {

  // Routes reserved for learners — admins and managers are still redirected
  private learnerOnlyRoutes = ['/cart', '/checkout', '/cv'];

  // Staff roles that are NOT allowed into learner-only areas
  private staffLockedRoles = ['admin', 'manager'];

  constructor(private authService: AuthService, private router: Router) {}

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean {
    const user = this.authService.getCurrentUser();
    if (!user) return true; // pas connecté → laisser passer (AuthGuard gère ça)

    const role = user.role;
    const staffRoles = ['admin', 'trainer', 'manager'];
    if (!staffRoles.includes(role)) return true; // user normal → libre

    // Learner-only areas stay off-limits for admins and managers
    if (this.staffLockedRoles.includes(role) &&
        this.learnerOnlyRoutes.some(r => state.url.startsWith(r))) {
      this.router.navigate([this.dashboardFor(role)]);
      return false;
    }

    // Homepage → dashboard (courses pages are now freely browsable)
    if (state.url === '/') {
      this.router.navigate([this.dashboardFor(role)]);
      return false;
    }

    return true;
  }

  private dashboardFor(role: string): string {
    const dashboardRoutes: Record<string, string> = {
      admin: '/admin-dashboard',
      trainer: '/trainer-dashboard',
      manager: '/manager-dashboard'
    };
    return dashboardRoutes[role] || '/';
  }
}
