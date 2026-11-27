import { Alert, Button, Card, CardContent, Stack, TextField, Typography } from '@mui/material';
import { MessageSquare } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Nudge } from '../types';
import { relativeDays } from '../utils/learningRules';
import { errorMessage } from '../services/api';

interface Props {
  nudges: Nudge[];
  asOf: string;
  onSubmit: (note: string) => Promise<void>;
}

/** Add-on: a shared "I reached out" log, so two coaches don't chase the same learner and follow-ups aren't lost. */
export default function NudgeCard({ nudges, asOf, onSubmit }: Props) {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit(note.trim());
      setNote('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card variant="outlined">
      <CardContent>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
          <MessageSquare size={18} />
          <Typography variant="h6">Check-ins</Typography>
        </Stack>
        <form onSubmit={submit}>
          <Stack spacing={1}>
            <TextField
              size="small"
              fullWidth
              placeholder="e.g. Messaged on Slack, back on Monday"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 500, 'aria-label': 'Check-in note' } }}
            />
            <Button type="submit" variant="outlined" disabled={saving || !note.trim()} sx={{ alignSelf: 'flex-start' }}>
              {saving ? 'Saving…' : 'Log check-in'}
            </Button>
          </Stack>
        </form>
        {error && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {error}
          </Alert>
        )}
        {nudges.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            No check-ins logged yet.
          </Typography>
        ) : (
          <Stack spacing={1} sx={{ mt: 1.5 }} component="ul" style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }}>
            {nudges.map((n) => (
              <li key={n.id}>
                <Typography variant="body2">{n.note}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {n.coachName} · {relativeDays(n.createdAt, asOf)}
                </Typography>
              </li>
            ))}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
