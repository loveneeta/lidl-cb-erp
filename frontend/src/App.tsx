import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';

const ExecutiveDashboardPage = lazy(() =>
  import('./pages/ExecutiveDashboardPage').then((m) => ({ default: m.ExecutiveDashboardPage }))
);
const PipelineOverviewPage = lazy(() =>
  import('./pages/PipelineOverviewPage').then((m) => ({ default: m.PipelineOverviewPage }))
);
const PredictivePlanningPage = lazy(() =>
  import('./pages/PredictivePlanningPage').then((m) => ({ default: m.PredictivePlanningPage }))
);
const ProductionOrdersPage = lazy(() =>
  import('./pages/ProductionOrdersPage').then((m) => ({ default: m.ProductionOrdersPage }))
);
const DepartmentWorkspacePage = lazy(() =>
  import('./pages/DepartmentWorkspacePage').then((m) => ({ default: m.DepartmentWorkspacePage }))
);
const TransfersPage = lazy(() =>
  import('./pages/TransfersPage').then((m) => ({ default: m.TransfersPage }))
);
const QualityControlPage = lazy(() =>
  import('./pages/QualityControlPage').then((m) => ({ default: m.QualityControlPage }))
);
const CentralStorePage = lazy(() =>
  import('./pages/CentralStorePage').then((m) => ({ default: m.CentralStorePage }))
);
const ProductsPage = lazy(() =>
  import('./pages/ProductsPage').then((m) => ({ default: m.ProductsPage }))
);
const MaterialsPage = lazy(() =>
  import('./pages/MaterialsPage').then((m) => ({ default: m.MaterialsPage }))
);
const ProcurementPage = lazy(() =>
  import('./pages/ProcurementPage').then((m) => ({ default: m.ProcurementPage }))
);
const UsersPage = lazy(() =>
  import('./pages/UsersPage').then((m) => ({ default: m.UsersPage }))
);
const AuditLogsPage = lazy(() =>
  import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        Initializing LIDL CB...
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="p-6 text-center text-sm text-slate-400">Loading module...</div>
      }
    >
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<ExecutiveDashboardPage />} />
          <Route path="/pipeline" element={<PipelineOverviewPage />} />
          <Route path="/predictive" element={<PredictivePlanningPage />} />
          <Route path="/orders" element={<ProductionOrdersPage />} />
          <Route path="/department" element={<DepartmentWorkspacePage />} />
          <Route path="/transfers" element={<TransfersPage />} />
          <Route path="/qc" element={<QualityControlPage />} />
          <Route path="/store" element={<CentralStorePage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/materials" element={<MaterialsPage />} />
          <Route path="/procurement" element={<ProcurementPage />} />
          {user.role === 'ADMIN' && <Route path="/users" element={<UsersPage />} />}
          <Route path="/audit" element={<AuditLogsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
