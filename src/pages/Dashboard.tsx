import { Alert, Box, MenuItem, Snackbar, Stack, TextField, Typography } from '@mui/material';
import { UserRound } from 'lucide-react';
import { useState } from 'react';
import CoursesCard from '../components/CoursesCard';
import NudgeCard from '../components/NudgeCard';
import RecommendationCard from '../components/RecommendationCard';
import { EmptyState, ErrorState, LoadingCards } from '../components/StateViews';
import SummaryCard from '../components/SummaryCard';
import { useAsync } from '../hooks/useAsync';
import { addNudge, enroll, errorMessage, fetchStudent } from '../services/api';
import type { Me, RosterEntry } from '../types';
import { learnerStatusMeta } from '../utils/learningRules';

interface Props {
  me: Me;
  roster: RosterEntry[];
  studentId: string | null;
  onSelect: (id: string) => void;
  /** Called after a write so the roster (triage) reflects the change too. */
  onChanged: () => void;
}

/** One learner: picker, summary, recommendation + enroll, courses, check-ins. */
export default function Dashboard({ me, roster, studentId, onSelect, onChanged }: Props) {
  // Only fetch learners the roster says are in this center (a pasted ?student= link may point elsewhere).
  const known = !!studentId && roster.some((s) => s.id === studentId);
  const student = useAsync(known && studentId ? () => fetchStudent(studentId) : null, [studentId, known, me.coach.id]);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const handleEnroll = async (courseId: string) => {
    if (!studentId) return;
    setEnrolling(true);
    setEnrollError(null);
    try {
      const title = student.data?.recommendation.course?.title;
      const updated = await enroll(studentId, courseId);
      student.setData(updated); // server returns the recomputed view: new course, new recommendation
      setToast(`Enrolled in ${title ?? 'course'}`);
      onChanged();
    } catch (err) {
      setEnrollError(errorMessage(err));
    } finally {
      setEnrolling(false);
    }
  };

  const handleNudge = async (note: string) => {
    if (!studentId) return;
    student.setData(await addNudge(studentId, note));
    onChanged();
  };

  return (
    <Stack spacing={2}>
      <TextField
        select
        label="Student"
        value={studentId ?? ''}
        onChange={(e) => {
          setEnrollError(null);
          onSelect(e.target.value);
        }}
        size="small"
        sx={{ maxWidth: { sm: 360 } }}
        disabled={roster.length === 0}
      >
        {roster.map((s) => (
          <MenuItem key={s.id} value={s.id}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', width: '100%' }}>
              <Box
                sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: `${learnerStatusMeta[s.status].color === 'default' ? 'grey' : learnerStatusMeta[s.status].color}.main` }}
              />
              <span>{s.name}</span>
            </Stack>
          </MenuItem>
        ))}
      </TextField>

      {!studentId ? (
        <EmptyState title="Pick a learner" icon={<UserRound size={32} />}>
          Choose a student to see goals, progress and what to take next.
        </EmptyState>
      ) : student.error ? (
        <ErrorState message={student.error} onRetry={student.reload} />
      ) : student.loading || !student.data || student.data.id !== studentId ? (
        <LoadingCards />
      ) : (
        <>
          <Typography variant="h5" component="h2">
            {student.data.name}
          </Typography>
          <SummaryCard student={student.data} />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' }, alignItems: 'start' }}>
            <CoursesCard courses={student.data.courses} asOf={me.asOf} />
            <Stack spacing={2}>
              <RecommendationCard
                recommendation={student.data.recommendation}
                onEnroll={handleEnroll}
                enrolling={enrolling}
                error={enrollError}
              />
              <NudgeCard nudges={student.data.nudges} asOf={me.asOf} onSubmit={handleNudge} />
            </Stack>
          </Box>
        </>
      )}

      <Snackbar open={!!toast} autoHideDuration={3000} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" variant="filled" onClose={() => setToast(null)}>
          {toast}
        </Alert>
      </Snackbar>
    </Stack>
  );
}
