import { Alert, Box, Card, CardContent, CardHeader, Chip, Divider, LinearProgress, Stack, Typography } from '@mui/material';
import { BookOpen } from 'lucide-react';
import { Fragment } from 'react';
import type { StudentCourse } from '../types';
import { courseStatusMeta, formatDate, relativeDays } from '../utils/learningRules';
import { EmptyState } from './StateViews';

function CourseRow({ c, asOf }: { c: StudentCourse; asOf: string }) {
  const meta = courseStatusMeta[c.status];
  const barColor = c.status === 'at-risk' ? 'error' : c.status === 'completed' ? 'inherit' : 'primary';
  return (
    <Box sx={{ py: 1.5 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
        <Typography variant="subtitle2">{c.title}</Typography>
        <Chip size="small" label={meta.label} color={meta.color} variant={c.status === 'at-risk' ? 'filled' : 'outlined'} />
      </Stack>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <LinearProgress
          variant="determinate"
          value={c.percent}
          color={barColor}
          sx={{ flex: 1, height: 8, borderRadius: 4 }}
          aria-label={`${c.title} ${c.percent}% complete`}
        />
        <Typography variant="body2" sx={{ minWidth: 40, textAlign: 'right', fontWeight: 600 }}>
          {c.percent}%
        </Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
        {c.completedLessons}/{c.totalLessons} lessons
        {c.status !== 'completed' && (
          <>
            {' · '}
            <Box component="span" sx={c.status === 'at-risk' ? { color: 'error.main', fontWeight: 600 } : undefined}>
              last active {relativeDays(c.lastActiveAt, asOf)}
            </Box>
          </>
        )}
        {c.skillsEarned && c.status !== 'completed' && ' · skills earned'}
        {c.status === 'completed' && ` · finished, enrolled ${formatDate(c.enrolledAt)}`}
      </Typography>
      {c.missingPrerequisites.length > 0 && (
        <Alert severity="warning" variant="outlined" sx={{ mt: 1, py: 0 }}>
          Enrolled before finishing {c.missingPrerequisites.join(', ')}.
        </Alert>
      )}
    </Box>
  );
}

export default function CoursesCard({ courses, asOf }: { courses: StudentCourse[]; asOf: string }) {
  return (
    <Card variant="outlined">
      <CardHeader title="Courses" slotProps={{ title: { variant: 'h6' } }} sx={{ pb: 0 }} />
      <CardContent sx={{ pt: 0.5 }}>
        {courses.length === 0 ? (
          <EmptyState title="No courses yet" icon={<BookOpen size={32} />}>
            Use the recommendation to enroll in a first course.
          </EmptyState>
        ) : (
          courses.map((c, i) => (
            <Fragment key={c.courseId}>
              {i > 0 && <Divider />}
              <CourseRow c={c} asOf={asOf} />
            </Fragment>
          ))
        )}
      </CardContent>
    </Card>
  );
}
