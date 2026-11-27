import { AppBar, Box, Chip, Container, MenuItem, TextField, Toolbar, Tooltip, Typography } from '@mui/material';
import { GraduationCap } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Coach, Me } from '../types';
import { formatDate } from '../utils/learningRules';

interface Props {
  coaches: Coach[];
  coachId: string | null;
  onCoachChange: (id: string) => void;
  me: Me | null;
  children: ReactNode;
}

export default function DashboardLayout({ coaches, coachId, onCoachChange, me, children }: Props) {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'grey.50' }}>
      <AppBar position="sticky" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar sx={{ gap: 1.5, flexWrap: 'wrap', py: { xs: 1, sm: 0 } }}>
          <GraduationCap size={24} />
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1, fontWeight: 700 }}>
            Upskill
          </Typography>
          {me?.demoClock && (
            <Tooltip title="Seed data is from Oct 2026, so the API evaluates 'now' at a fixed demo date. Set AS_OF=now for the real clock.">
              <Chip size="small" variant="outlined" label={`As of ${formatDate(me.asOf, { day: 'numeric', month: 'short', year: 'numeric' })}`} />
            </Tooltip>
          )}
          {/* Stand-in for sign-in: choosing a coach decides which center's data the API returns. */}
          <TextField
            select
            size="small"
            label="Signed in as"
            value={coachId ?? ''}
            onChange={(e) => onCoachChange(e.target.value)}
            sx={{ minWidth: 220, width: { xs: '100%', sm: 'auto' } }}
          >
            {coaches.map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.name} · {c.centerName}
              </MenuItem>
            ))}
          </TextField>
        </Toolbar>
      </AppBar>
      <Container maxWidth="lg" sx={{ py: { xs: 2, sm: 3 } }}>
        {children}
      </Container>
    </Box>
  );
}
