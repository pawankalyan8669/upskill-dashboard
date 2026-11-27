import { Box, Card, CardContent, Chip, Stack, Tooltip, Typography } from '@mui/material';
import { Check, Target } from 'lucide-react';
import type { StudentView } from '../types';
import { formatDate, weekdayInitial } from '../utils/learningRules';

function GoalRow({ goal }: { goal: StudentView['goals'][number] }) {
  let hint: string;
  if (goal.earned) hint = 'Earned';
  else if (goal.lessonsLeft === null) hint = 'Not started';
  else hint = `${goal.lessonsLeft} lesson${goal.lessonsLeft === 1 ? '' : 's'} to go in ${goal.viaCourseTitle}`;
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <Box sx={{ color: goal.earned ? 'success.main' : 'text.disabled', display: 'flex' }}>
        {goal.earned ? <Check size={18} /> : <Target size={18} />}
      </Box>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {goal.name}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {hint}
      </Typography>
    </Stack>
  );
}

export default function SummaryCard({ student }: { student: StudentView }) {
  const { goals, earnedSkills, activeDays } = student;
  return (
    <Card variant="outlined">
      <CardContent>
        <Box
          sx={{
            display: 'grid',
            gap: 3,
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: '1.2fr 1fr 1fr' },
          }}
        >
          <section aria-labelledby="goals-h">
            <Typography id="goals-h" variant="overline" color="text.secondary">
              Goals
            </Typography>
            {goals.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No goals set yet.
              </Typography>
            ) : (
              <Stack spacing={0.75}>
                {goals.map((g) => (
                  <GoalRow key={g.skill} goal={g} />
                ))}
              </Stack>
            )}
          </section>

          <section aria-labelledby="skills-h">
            <Typography id="skills-h" variant="overline" color="text.secondary">
              Earned skills
            </Typography>
            {earnedSkills.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                None yet. A skill is earned at 80% of a course that teaches it.
              </Typography>
            ) : (
              <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                {earnedSkills.map((s) => (
                  <Chip key={s.id} label={s.name} size="small" color="primary" variant="outlined" />
                ))}
              </Stack>
            )}
          </section>

          <section aria-labelledby="active-h">
            <Typography id="active-h" variant="overline" color="text.secondary">
              Active days · last 7
            </Typography>
            <Typography variant="h4" component="p" sx={{ lineHeight: 1.1, mb: 1 }}>
              {activeDays.count}
              <Typography component="span" variant="body2" color="text.secondary">
                {' '}
                / 7
              </Typography>
            </Typography>
            <Stack direction="row" spacing={0.5} aria-hidden>
              {activeDays.days.map((d) => (
                <Tooltip key={d.date} title={`${formatDate(d.date)}: ${d.active ? 'active' : 'no activity'}`}>
                  <Box sx={{ textAlign: 'center' }}>
                    <Box
                      sx={{
                        width: 22,
                        height: 22,
                        borderRadius: 1,
                        bgcolor: d.active ? 'primary.main' : 'action.hover',
                      }}
                    />
                    <Typography variant="caption" color="text.secondary">
                      {weekdayInitial(d.date)}
                    </Typography>
                  </Box>
                </Tooltip>
              ))}
            </Stack>
          </section>
        </Box>
      </CardContent>
    </Card>
  );
}
