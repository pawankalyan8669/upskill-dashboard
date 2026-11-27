import axios, { AxiosError } from 'axios';
import type { Coach, Me, RosterEntry, StudentView } from '../types';

const api = axios.create({ baseURL: '/api', timeout: 10000 });

// Stand-in for real auth: the selected coach is sent on every request and the
// server scopes all data to that coach's center.
let coachId: string | null = null;
export const setCoachId = (id: string | null) => {
  coachId = id;
};
api.interceptors.request.use((config) => {
  if (coachId) config.headers.set('X-Coach-Id', coachId);
  return config;
});

export function errorMessage(err: unknown): string {
  if (err instanceof AxiosError) {
    const serverMsg = (err.response?.data as { error?: string } | undefined)?.error;
    if (serverMsg) return serverMsg;
    // No response, or a bare 5xx from the dev proxy when the API is down.
    if (!err.response || err.response.status >= 500) return 'Cannot reach the API. Is the server running (npm run dev in server/)?';
  }
  return 'Something went wrong. Please try again.';
}

export const fetchCoaches = () => api.get<Coach[]>('/coaches').then((r) => r.data);
export const fetchMe = () => api.get<Me>('/me').then((r) => r.data);
export const fetchRoster = () => api.get<RosterEntry[]>('/students').then((r) => r.data);
export const fetchStudent = (id: string) => api.get<StudentView>(`/students/${id}`).then((r) => r.data);
export const enroll = (studentId: string, courseId: string) =>
  api.post<StudentView>(`/students/${studentId}/enrollments`, { courseId }).then((r) => r.data);
export const addNudge = (studentId: string, note: string) =>
  api.post<StudentView>(`/students/${studentId}/nudges`, { note }).then((r) => r.data);

export default api;
