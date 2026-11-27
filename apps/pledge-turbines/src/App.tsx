import { Navigate, Route, Routes } from 'react-router-dom';

import { AboutPage } from './pages/AboutPage';
import { AnemometerPage } from './pages/AnemometerPage';
import { FactorBookPage } from './pages/FactorBookPage';
import { HomePage } from './pages/HomePage';
import { HubPage } from './pages/HubPage';
import { YieldReportPage } from './pages/YieldReportPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/hub" element={<HubPage />} />
      <Route path="/anemometer" element={<AnemometerPage />} />
      <Route path="/factors" element={<FactorBookPage />} />
      <Route path="/yield" element={<YieldReportPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
