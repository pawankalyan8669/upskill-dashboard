import { CssBaseline, ThemeProvider, createTheme } from '@mui/material';
import { useEffect, useState } from 'react';
import { ErrorState, LoadingCards } from './components/StateViews';
import { useAsync } from './hooks/useAsync';
import DashboardLayout from './layouts/DashboardLayout';
import CoachDashboard from './pages/CoachDashboard';
import { fetchCoaches, fetchMe, setCoachId as setApiCoach } from './services/api';

const theme = createTheme({
  palette: { primary: { main: '#3949ab' } },
  shape: { borderRadius: 10 },
  typography: { fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
});

const STORAGE_KEY = 'upskill.coachId';

function App() {
  const coaches = useAsync(fetchCoaches, []);
  const [coachId, setCoachId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));

  // Use the stored coach if it still exists, otherwise default to the first one.
  const validCoach = coaches.data?.some((c) => c.id === coachId) ? coachId : (coaches.data?.[0]?.id ?? null);
  // Set synchronously before child effects fire their requests.
  setApiCoach(validCoach);

  useEffect(() => {
    if (validCoach) localStorage.setItem(STORAGE_KEY, validCoach);
  }, [validCoach]);

  const me = useAsync(validCoach ? fetchMe : null, [validCoach]);

  let body;
  if (coaches.error) body = <ErrorState message={coaches.error} onRetry={coaches.reload} />;
  else if (me.error) body = <ErrorState message={me.error} onRetry={me.reload} />;
  else if (coaches.data?.length === 0) body = <ErrorState message="No coaches found. Check server/data/centers.json." />;
  else if (!me.data || me.loading) body = <LoadingCards />;
  else body = <CoachDashboard key={me.data.coach.id} me={me.data} />;

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <DashboardLayout coaches={coaches.data ?? []} coachId={validCoach} onCoachChange={setCoachId} me={me.data}>
        {body}
      </DashboardLayout>
    </ThemeProvider>
  );
}

export default App;
