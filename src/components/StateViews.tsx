import { Alert, Box, Button, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';

export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <Stack spacing={2} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} variant="outlined">
          <CardContent>
            <Skeleton width="40%" height={28} />
            <Skeleton width="90%" />
            <Skeleton width="70%" />
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Alert
      severity="error"
      action={
        onRetry && (
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        )
      }
    >
      {message}
    </Alert>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <Box sx={{ textAlign: 'center', py: 3, px: 2, color: 'text.secondary' }}>
      {icon && <Box sx={{ mb: 1, opacity: 0.6 }}>{icon}</Box>}
      <Typography variant="subtitle1" color="text.primary" gutterBottom>
        {title}
      </Typography>
      {children && <Typography variant="body2">{children}</Typography>}
    </Box>
  );
}
