import { CardStatementsView } from '@/components/card-statements/card-statements-view';
import { ProtectedRoute } from '@/components/protected-route';

export default function CardStatementsPage() {
  return (
    <ProtectedRoute>
      <CardStatementsView />
    </ProtectedRoute>
  );
}
