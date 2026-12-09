"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isDemoLoginEnabled, isSupabaseConfigured, supabase } from "@/lib/supabaseClient";

export type UserRole = "platform_admin" | "school_admin" | "teacher" | "subject_lead" | "viewer";

export type AppUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  schoolId: string;
  assignedSubjects: string[];
  active: boolean;
  createdAt?: string;
  lastLoginAt?: string | null;
};

type AuthContextValue = {
  currentUser: AppUser | null;
  realUser: AppUser | null;
  users: AppUser[];
  isDemoMode: boolean;
  isSupabaseConfigured: boolean;
  authLoading: boolean;
  mustChangePassword: boolean;
  accessDeniedMessage: string;
  previewRole: UserRole | null;
  isRolePreview: boolean;
  canPreviewRoles: boolean;
  setPreviewRole: (role: UserRole | null) => void;
  clearRolePreview: () => void;
  signInWithPassword: (email: string, password: string) => Promise<string>;
  resetPassword: (email: string) => Promise<string>;
  sendSignInLink: (email: string) => Promise<string>;
  loginAs: (userId: string) => void;
  logout: () => void;
  createUser: (user: Omit<AppUser, "id">) => void;
  updateUser: (userId: string, patch: Partial<AppUser>) => void;
  deactivateUser: (userId: string) => void;
  canManagePlatform: boolean;
  canManageSchool: boolean;
  canManageUsers: boolean;
  canEditMappings: boolean;
  canEditSubject: (subject: string) => boolean;
  canAccessRole: (roles: UserRole[]) => boolean;
};

const usersKey = "skills-tracker-users";
const currentUserKey = "skills-tracker-current-user";
const previewRoleKey = "skills-tracker-preview-role";

export const roleLabels: Record<UserRole, string> = {
  platform_admin: "Platform admin",
  school_admin: "School admin",
  teacher: "Teacher",
  subject_lead: "Subject lead",
  viewer: "Viewer"
};

export const roleDescriptions: Record<UserRole, string> = {
  platform_admin: "Can access platform admin and manage schools.",
  school_admin: "Can manage their own school, users, frameworks, branding and mappings.",
  teacher: "Can add and edit curriculum mapping entries for assigned subjects.",
  subject_lead: "Can manage assigned subject mapping entries.",
  viewer: "Can view curriculum visibility information only."
};

const defaultUsers: AppUser[] = [
  {
    id: "user-platform-admin",
    name: "Platform Admin",
    email: "platform.admin@skillstracker.wales",
    role: "platform_admin",
    schoolId: "school_caerleon",
    assignedSubjects: [],
    active: true
  },
  {
    id: "user-school-admin",
    name: "School Admin",
    email: "school.admin@caerleon.school",
    role: "school_admin",
    schoolId: "school_caerleon",
    assignedSubjects: [],
    active: true
  },
  {
    id: "user-teacher",
    name: "Teacher",
    email: "teacher@caerleon.school",
    role: "teacher",
    schoolId: "school_caerleon",
    assignedSubjects: [],
    active: true
  },
  {
    id: "user-subject-lead",
    name: "Subject Lead",
    email: "subject.lead@caerleon.school",
    role: "subject_lead",
    schoolId: "school_caerleon",
    assignedSubjects: ["Art", "Chemistry", "English"],
    active: true
  },
  {
    id: "user-viewer",
    name: "Viewer",
    email: "viewer@caerleon.school",
    role: "viewer",
    schoolId: "school_caerleon",
    assignedSubjects: [],
    active: true
  }
];

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<AppUser[]>(defaultUsers);
  const [currentUserId, setCurrentUserId] = useState(defaultUsers[1].id);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [liveUser, setLiveUser] = useState<AppUser | null>(null);
  const [authLoading, setAuthLoading] = useState(!isDemoLoginEnabled && isSupabaseConfigured);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState("");
  const [previewRole, setPreviewRoleState] = useState<UserRole | null>(null);

  useEffect(() => {
    if (!isDemoLoginEnabled) return;

    const savedUsers = window.localStorage.getItem(usersKey);
    const savedCurrentUser = window.localStorage.getItem(currentUserKey);

    if (savedUsers) {
      try {
        setUsers(mergeDefaultUsers(JSON.parse(savedUsers) as AppUser[]));
      } catch {
        setUsers(defaultUsers);
      }
    }

    if (savedCurrentUser) setCurrentUserId(savedCurrentUser);
  }, []);

  useEffect(() => {
    if (!isDemoLoginEnabled) return;
    window.localStorage.setItem(usersKey, JSON.stringify(users));
  }, [users]);

  useEffect(() => {
    if (!isDemoLoginEnabled) return;
    window.localStorage.setItem(currentUserKey, currentUserId);
  }, [currentUserId]);

  useEffect(() => {
    const savedPreviewRole = window.localStorage.getItem(previewRoleKey);
    if (isUserRole(savedPreviewRole)) setPreviewRoleState(savedPreviewRole);
  }, []);

  useEffect(() => {
    if (previewRole) window.localStorage.setItem(previewRoleKey, previewRole);
    else window.localStorage.removeItem(previewRoleKey);
  }, [previewRole]);

  useEffect(() => {
    if (isDemoLoginEnabled) return;

    if (!supabase) {
      setLiveUser(null);
      setAuthLoading(false);
      setAccessDeniedMessage(
        "Supabase environment variables are missing. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    const client = supabase;
    let mounted = true;

    async function loadStaffProfile(userId: string) {
      const { data: profile, error } = await client
        .from("staff_profiles")
        .select("id,email,display_name,assigned_subjects")
        .eq("id", userId)
        .maybeSingle();

      const { data: memberships, error: membershipError } = await client
        .from("school_users")
        .select("school_id,role,active")
        .eq("user_id", userId)
        .eq("active", true);

      if (!mounted) return;

      if (error || membershipError) {
        setLiveUser(null);
        setAccessDeniedMessage("Staff profile could not be checked. Please contact your school administrator.");
        return;
      }

      const membership = selectPrimaryMembership((memberships ?? []) as { school_id: string; role: UserRole; active: boolean }[]);

      if (!profile || !membership) {
        setLiveUser(null);
        setAccessDeniedMessage("Access denied. Your staff profile is missing or inactive.");
        return;
      }

      setLiveUser({
        id: profile.id,
        name: profile.display_name || profile.email || "Staff user",
        email: profile.email || "",
        role: membership.role,
        schoolId: membership.school_id,
        assignedSubjects: Array.isArray(profile.assigned_subjects) ? profile.assigned_subjects.map((subject) => String(subject).trim()).filter(Boolean) : [],
        active: membership.active
      });
      setAccessDeniedMessage("");
    }

    async function loadUser() {
      setAuthLoading(true);

      const { data, error } = await client.auth.getUser();

      if (!mounted) return;

      if (error || !data.user) {
        setLiveUser(null);
        setAccessDeniedMessage("");
        setAuthLoading(false);
        return;
      }

      const required = data.user.app_metadata?.must_change_password === true;
      setMustChangePassword(required);
      if (required) setLiveUser(null);
      else await loadStaffProfile(data.user.id);

      if (mounted) setAuthLoading(false);
    }

    async function syncSecureAppSession(session: { access_token: string; refresh_token?: string; expires_in?: number } | null) {
      if (!session?.access_token) return;
      await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          expires_in: session.expires_in
        })
      }).catch(() => undefined);
    }

    loadUser();

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        setMustChangePassword(false);
        setLiveUser(null);
        setAccessDeniedMessage("");
        setAuthLoading(false);
        return;
      }

      const required = session.user.app_metadata?.must_change_password === true;
      setMustChangePassword(required);
      void syncSecureAppSession(session);
      if (required) {
        setLiveUser(null);
        setAuthLoading(false);
        return;
      }
      setAuthLoading(true);
      loadStaffProfile(session.user.id).finally(() => {
        if (mounted) setAuthLoading(false);
      });
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const realUser = isDemoLoginEnabled
    ? users.find((user) => user.id === currentUserId && user.active) ?? users.find((user) => user.active) ?? null
    : liveUser;
  const canPreviewRoles = realUser?.role === "platform_admin";
  const activePreviewRole = canPreviewRoles && previewRole && previewRole !== realUser.role ? previewRole : null;
  const currentUser = realUser && activePreviewRole ? previewUserForRole(realUser, activePreviewRole) : realUser;

  const canManagePlatform = currentUser?.role === "platform_admin";
  const canManageSchool = currentUser?.role === "platform_admin" || currentUser?.role === "school_admin";
  const canManageUsers = canManageSchool;
  const canEditMappings = canManageSchool || currentUser?.role === "teacher" || currentUser?.role === "subject_lead";

  const value = useMemo<AuthContextValue>(
    () => ({
      currentUser,
      realUser,
      users,
      isDemoMode: isDemoLoginEnabled,
      isSupabaseConfigured,
      authLoading,
      mustChangePassword,
      accessDeniedMessage,
      previewRole: activePreviewRole,
      isRolePreview: Boolean(activePreviewRole),
      canPreviewRoles,
      setPreviewRole: (role) => {
        if (!canPreviewRoles || role === realUser?.role) {
          setPreviewRoleState(null);
          return;
        }
        setPreviewRoleState(role);
      },
      clearRolePreview: () => setPreviewRoleState(null),
      signInWithPassword: async (email, password) => {
        if (!supabase) return "Supabase environment variables are missing.";

        const client = supabase;
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) return error.message;

        if (data.session) {
          const response = await fetch("/api/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              access_token: data.session.access_token,
              refresh_token: data.session.refresh_token,
              expires_in: data.session.expires_in
            })
          });

          if (!response.ok) return "Could not create a secure app session.";
        }

        return "";
      },
      resetPassword: async (email) => {
        if (!supabase) return "Supabase environment variables are missing.";

        const client = supabase;
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: typeof window === "undefined" ? undefined : `${window.location.origin}/reset-password`
        });
        return error?.message ?? "";
      },
      sendSignInLink: async (email) => {
        if (!supabase) return "Supabase environment variables are missing.";

        const client = supabase;
        const { error } = await client.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: typeof window === "undefined" ? undefined : `${window.location.origin}/login`
          }
        });

        return error?.message ?? "";
      },
      loginAs: (userId) => {
        if (!isDemoLoginEnabled) return;

        const nextUser = users.find((user) => user.id === userId && user.active);
        if (nextUser) {
          setCurrentUserId(nextUser.id);
          setPreviewRoleState(null);
        }
      },
      logout: () => {
        if (isDemoLoginEnabled) {
          setCurrentUserId("");
          return;
        }

        supabase?.auth.signOut();
        void fetch("/api/auth/session", { method: "DELETE" });
        setLiveUser(null);
      },
      createUser: (user) => {
        if (!isDemoLoginEnabled) return;
        setUsers((current) => [...current, { ...user, id: `user-${Date.now()}` }]);
      },
      updateUser: (userId, patch) => {
        if (!isDemoLoginEnabled) return;
        setUsers((current) => current.map((user) => (user.id === userId ? { ...user, ...patch } : user)));
      },
      deactivateUser: (userId) => {
        if (!isDemoLoginEnabled) return;
        setUsers((current) => current.map((user) => (user.id === userId ? { ...user, active: false } : user)));
      },
      canManagePlatform,
      canManageSchool,
      canManageUsers,
      canEditMappings,
      canEditSubject: (subject) => {
        if (!currentUser) return false;
        if (currentUser.role === "platform_admin" || currentUser.role === "school_admin") return true;
        if (currentUser.role === "teacher" || currentUser.role === "subject_lead") return hasAssignedSubject(currentUser.assignedSubjects, subject);
        return false;
      },
      canAccessRole: (roles) => !!currentUser && roles.includes(currentUser.role)
    }),
    [mustChangePassword, accessDeniedMessage, authLoading, canEditMappings, canManagePlatform, canManageSchool, canManageUsers, currentUser, users]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function normaliseSubjectName(subject: string) {
  return subject.trim().toLowerCase();
}

function hasAssignedSubject(assignedSubjects: string[], subject: string) {
  if (assignedSubjects.includes("__all_subjects__")) return true;
  const selected = normaliseSubjectName(subject);
  return assignedSubjects.some((assignedSubject) => normaliseSubjectName(assignedSubject) === selected);
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}

export function roleBadgeClass(role: UserRole) {
  if (role === "platform_admin") return "bg-slate-900 text-white";
  if (role === "school_admin") return "bg-[#f7edf3] text-[#571435]";
  if (role === "teacher") return "bg-green-50 text-green-800";
  if (role === "subject_lead") return "bg-blue-50 text-blue-800";
  return "bg-gray-100 text-gray-700";
}

function mergeDefaultUsers(savedUsers: AppUser[]) {
  const savedIds = new Set(savedUsers.map((user) => user.id));
  return [...savedUsers, ...defaultUsers.filter((user) => !savedIds.has(user.id))];
}

function selectPrimaryMembership(memberships: { school_id: string; role: UserRole; active: boolean }[]) {
  return memberships
    .filter((membership) => membership.active)
    .sort((a, b) => roleRank(a.role) - roleRank(b.role))[0] ?? null;
}

function previewUserForRole(user: AppUser, role: UserRole): AppUser {
  return {
    ...user,
    role,
    assignedSubjects: role === "teacher" || role === "subject_lead" ? ["__all_subjects__"] : user.assignedSubjects
  };
}

function isUserRole(value: string | null): value is UserRole {
  return value === "platform_admin" || value === "school_admin" || value === "teacher" || value === "subject_lead" || value === "viewer";
}

function roleRank(role: UserRole) {
  if (role === "platform_admin") return 1;
  if (role === "school_admin") return 2;
  if (role === "subject_lead") return 3;
  if (role === "teacher") return 4;
  return 5;
}
