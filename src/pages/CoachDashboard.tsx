import { Box, Card, CardHeader, Tab, Tabs, useMediaQuery, useTheme } from '@mui/material';
import { useEffect, useState } from 'react';
import RosterList from '../components/RosterList';
import { ErrorState, LoadingCards } from '../components/StateViews';
import { useAsync } from '../hooks/useAsync';
import { fetchRoster } from '../services/api';
import type { Me } from '../types';
import Dashboard from './Dashboard';

const readStudentParam = () => new URLSearchParams(window.location.search).get('student');

/** Coach home: triage roster for the coach's center + the selected learner. */
export default function CoachDashboard({ me }: { me: Me }) {
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up('md'));
  const roster = useAsync(fetchRoster, [me.coach.id]);
  const [studentId, setStudentId] = useState<string | null>(readStudentParam);
  const [tab, setTab] = useState<'triage' | 'student'>(readStudentParam() ? 'student' : 'triage');

  // Ignore a selection that is not in this coach's center (e.g. a link from another center).
  const selectedId = roster.data && studentId && !roster.data.some((s) => s.id === studentId) ? null : studentId;

  // Keep the selection in the URL so a coach can share or reload a learner view.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set('student', selectedId);
    else url.searchParams.delete('student');
    window.history.replaceState(null, '', url);
  }, [selectedId]);

  const select = (id: string) => {
    setStudentId(id);
    setTab('student');
  };

  const triage = (
    <Card variant="outlined" sx={{ position: { md: 'sticky' }, top: { md: 80 } }}>
      <CardHeader title={`${me.center.name} learners`} slotProps={{ title: { variant: 'h6' } }} sx={{ pb: 0.5 }} />
      {roster.error ? (
        <Box sx={{ p: 2 }}>
          <ErrorState message={roster.error} onRetry={roster.reload} />
        </Box>
      ) : roster.loading && !roster.data ? (
        <Box sx={{ p: 2 }}>
          <LoadingCards count={2} />
        </Box>
      ) : (
        <RosterList roster={roster.data ?? []} selectedId={selectedId} onSelect={select} asOf={me.asOf} centerName={me.center.name} />
      )}
    </Card>
  );

  const detail = <Dashboard me={me} roster={roster.data ?? []} studentId={selectedId} onSelect={select} onChanged={roster.reload} />;

  if (wide) {
    return (
      <Box sx={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 3, alignItems: 'start' }}>
        {triage}
        {detail}
      </Box>
    );
  }

  return (
    <>
      <Tabs value={tab} onChange={(_e, v) => setTab(v)} variant="fullWidth" sx={{ mb: 2 }}>
        <Tab value="triage" label="Triage" />
        <Tab value="student" label="Student" />
      </Tabs>
      {tab === 'triage' ? triage : detail}
    </>
  );
}
