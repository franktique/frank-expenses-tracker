import { ConciliacionView } from '@/components/conciliacion/conciliacion-view';
import { ProtectedRoute } from '@/components/protected-route';

export default function ConciliacionPage() {
  return (
    <ProtectedRoute>
      <ConciliacionView />
    </ProtectedRoute>
  );
}
