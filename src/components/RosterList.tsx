import { Box, Chip, List, ListItemButton, ListItemText, Stack, Typography } from '@mui/material';
import { Users } from 'lucide-react';
import type { RosterEntry } from '../types';
import { learnerStatusMeta, relativeDays } from '../utils/learningRules';
import { EmptyState } from './StateViews';

interface Props {
  roster: RosterEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  asOf: string;
  centerName: string;
}

function detail(s: RosterEntry): string {
  if (s.status === 'at-risk') return `${s.atRiskCourses.join(', ')} · idle ${s.maxDaysInactive} days`;
  if (s.status === 'no-active-course') return 'Not enrolled in anything yet';
  return `${s.activeDays7} active day${s.activeDays7 === 1 ? '' : 's'} this week`;
}

/** Add-on: triage list. At-risk learners first, longest-idle on top, so a coach can work top-down. */
export default function RosterList({ roster, selectedId, onSelect, asOf, centerName }: Props) {
  if (roster.length === 0) {
    return (
      <EmptyState title={`No learners at ${centerName} yet`} icon={<Users size={32} />}>
        Learners appear here once they join this center.
      </EmptyState>
    );
  }
  const atRisk = roster.filter((s) => s.status === 'at-risk').length;
  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 1 }}>
        {atRisk === 0 ? 'Everyone is on track.' : `${atRisk} of ${roster.length} learners need attention.`}
      </Typography>
      <List dense disablePadding>
        {roster.map((s) => {
          const meta = learnerStatusMeta[s.status];
          return (
            <ListItemButton
              key={s.id}
              selected={s.id === selectedId}
              onClick={() => onSelect(s.id)}
              sx={{ alignItems: 'flex-start', py: 1.25 }}
            >
              <ListItemText
                primary={
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant="subtitle2" component="span" noWrap>
                      {s.name}
                    </Typography>
                    <Chip size="small" label={meta.label} color={meta.color} variant={s.status === 'on-track' ? 'outlined' : 'filled'} />
                  </Stack>
                }
                secondary={
                  <Box component="span" sx={{ display: 'block' }}>
                    {detail(s)}
                    {s.lastNudgeAt && (
                      <Box component="span" sx={{ display: 'block', fontStyle: 'italic' }}>
                        Nudged {relativeDays(s.lastNudgeAt, asOf)}
                      </Box>
                    )}
                  </Box>
                }
              />
            </ListItemButton>
          );
        })}
      </List>
    </>
  );
}
