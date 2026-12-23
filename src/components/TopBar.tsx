import {
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Home,
  LogOut,
  MessageCircle,
  ShieldCheck,
  User,
  Video,
} from 'lucide-react';
import { ASSETS } from '../data/seedData';
import type { NavView, UserProfile } from '../types/edu';
import { getRoleLabel } from '../utils/savoir';

interface TopBarProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  profile: UserProfile;
  pendingAnnouncementsCount: number;
  pendingClaimsCount: number;
  onSignOut: () => void;
}

interface NavItem {
  id: NavView;
  label: string;
  shortLabel: string;
  icon: typeof Home;
  badge?: number;
}

export function TopBar({
  activeView,
  onNavigate,
  profile,
  pendingAnnouncementsCount,
  pendingClaimsCount,
  onSignOut,
}: TopBarProps) {
  const isAdmin = profile.role === 'admin';
  const isTeacherOrAdmin = profile.role === 'teacher' || isAdmin;

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Accueil', shortLabel: 'Accueil', icon: Home },
    { id: 'courses', label: 'Cours', shortLabel: 'Cours', icon: BookOpen },
    { id: 'live', label: 'Live', shortLabel: 'Live', icon: Video },
    { id: 'messages', label: 'Messages', shortLabel: 'Msgs', icon: MessageCircle },
    {
      id: 'assignments',
      label: 'Devoirs',
      shortLabel: 'Devoirs',
      icon: ClipboardCheck,
      badge: isTeacherOrAdmin && pendingClaimsCount > 0 ? pendingClaimsCount : undefined,
    },
    {
      id: 'announcements',
      label: 'Communiqués',
      shortLabel: 'Infos',
      icon: Bell,
      badge: isAdmin && pendingAnnouncementsCount > 0 ? pendingAnnouncementsCount : undefined,
    },
    { id: 'agenda', label: 'Agenda', shortLabel: 'Agenda', icon: CalendarDays },
    { id: 'profile', label: 'Profil', shortLabel: 'Profil', icon: User },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Admin',
      shortLabel: 'Admin',
      icon: ShieldCheck,
      badge:
        pendingAnnouncementsCount + pendingClaimsCount > 0
          ? pendingAnnouncementsCount + pendingClaimsCount
          : undefined,
    });
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex shrink-0 items-center gap-3 text-left focus:outline-none"
          >
            <img
              src={ASSETS.logoSavoir}
              alt="Logo Savoir"
              className="h-11 w-11 rounded-xl object-cover shadow-sm ring-1 ring-slate-200 dark:ring-slate-700"
            />
            <div className="hidden sm:block">
              <span className="block text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                Savoir
              </span>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {getRoleLabel(profile.role)}
              </span>
            </div>
          </button>

          <nav
            aria-label="Navigation principale"
            className="hidden items-center gap-1 lg:flex"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#0369A1] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span
                      className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {profile.photoUrl ? (
                <img
                  src={profile.photoUrl}
                  alt={profile.displayName}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0369A1]/15 text-xs font-bold text-[#0369A1] dark:text-sky-300">
                  {profile.displayName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="max-w-28 truncate sm:max-w-36">{profile.displayName}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              title="Se déconnecter"
              aria-label="Se déconnecter"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-safe backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 lg:hidden"
      >
        <div className="flex items-stretch justify-around px-1 py-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-medium transition-colors ${
                  active
                    ? 'text-[#0369A1] dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.shortLabel}</span>
                {item.badge ? (
                  <span className="absolute right-1.5 top-0.5 h-2 w-2 rounded-full bg-amber-500" />
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
