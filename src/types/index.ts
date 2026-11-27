// Mirrors the API responses in server/src/repo.js and server/src/app.js.

export type CourseStatus = 'completed' | 'on-track' | 'at-risk';
export type LearnerStatus = 'at-risk' | 'on-track' | 'no-active-course';
export type RecommendationKind = 'recommend' | 'blocked' | 'keep-going' | 'done' | 'no-goals' | 'none';

export interface Coach {
  id: string;
  name: string;
  centerId: string;
  centerName: string;
}

export interface Me {
  coach: { id: string; name: string };
  center: { id: string; name: string; timezone: string };
  asOf: string;
  demoClock: boolean;
  rules: { atRiskAfterDays: number; skillEarnedAtPercent: number };
}

export interface RosterEntry {
  id: string;
  name: string;
  status: LearnerStatus;
  atRiskCourses: string[];
  maxDaysInactive: number | null;
  activeDays7: number;
  goalsEarned: number;
  goalsTotal: number;
  lastNudgeAt: string | null;
}

export interface GoalGap {
  skill: string;
  name: string;
  earned: boolean;
  lessonsLeft: number | null;
  viaCourseId: string | null;
  viaCourseTitle: string | null;
}

export interface StudentCourse {
  courseId: string;
  title: string;
  skills: string[];
  completedLessons: number;
  totalLessons: number;
  percent: number;
  skillsEarned: boolean;
  status: CourseStatus;
  enrolledAt: string;
  lastActiveAt: string;
  daysInactive: number;
  missingPrerequisites: string[];
}

export interface Nudge {
  id: number;
  note: string;
  createdAt: string;
  coachName: string;
}

export interface StudentView {
  id: string;
  name: string;
  center: { id: string; name: string };
  goals: GoalGap[];
  earnedSkills: { id: string; name: string }[];
  activeDays: { count: number; days: { date: string; active: boolean }[] };
  courses: StudentCourse[];
  recommendation: {
    kind: RecommendationKind;
    reason: string;
    course: { id: string; title: string; skills: string[]; totalLessons: number } | null;
  };
  nudges: Nudge[];
}
