import { ProjectionEditor } from '@/components/business-projections/projection-editor';

export const metadata = {
  title: 'Nueva proyección de ingresos | Budget Tracker',
};

export default function NewIncomeProjectionPage() {
  return (
    <div className="w-[100vw] max-w-full">
      <div className="container mx-auto max-w-5xl px-4 py-6">
        <h1 className="mb-6 text-2xl font-bold">
          Nueva proyección de ingresos
        </h1>
        <ProjectionEditor />
      </div>
    </div>
  );
}
