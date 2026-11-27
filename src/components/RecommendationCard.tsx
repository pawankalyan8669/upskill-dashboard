import { Alert, Button, Card, CardContent, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import { Sparkles } from 'lucide-react';
import type { StudentView } from '../types';

interface Props {
  recommendation: StudentView['recommendation'];
  onEnroll: (courseId: string) => void;
  enrolling: boolean;
  error: string | null;
}

const fallbackTitle: Record<string, string> = {
  'keep-going': 'Keep going',
  blocked: 'Next course is locked',
  done: 'All goals earned',
  'no-goals': 'No goals yet',
  none: 'Nothing to recommend',
};

export default function RecommendationCard({ recommendation, onEnroll, enrolling, error }: Props) {
  const { course, reason, kind } = recommendation;
  return (
    <Card variant="outlined" sx={{ borderColor: course ? 'primary.main' : undefined, borderWidth: course ? 2 : 1 }}>
      <CardContent>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1, color: 'primary.main' }}>
          <Sparkles size={18} />
          <Typography variant="overline">Recommended next</Typography>
        </Stack>
        <Typography variant="h6" gutterBottom>
          {course ? course.title : fallbackTitle[kind]}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: course ? 1.5 : 0 }}>
          {reason}
        </Typography>
        {course && (
          <>
            <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75, mb: 2 }}>
              {course.skills.map((s) => (
                <Chip key={s} label={s} size="small" />
              ))}
              <Chip label={`${course.totalLessons} lessons`} size="small" variant="outlined" />
            </Stack>
            <Button
              variant="contained"
              fullWidth
              size="large"
              disabled={enrolling}
              onClick={() => onEnroll(course.id)}
              startIcon={enrolling ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {enrolling ? 'Enrolling…' : `Enroll in ${course.title}`}
            </Button>
          </>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {error}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
