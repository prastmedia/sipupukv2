import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import TableEnhancements from './components/TableEnhancements.tsx';
import './index.css';
import './styles/dashboard-refinement.css';
import './styles/rekapitulasi-refinement.css';
import './styles/transaksi-refinement.css';
import './styles/master-data-refinement.css';
import './styles/kios-coverage-refinement.css';
import './styles/master-wilayah-refinement.css';
import './styles/monitoring-audit-login-refinement.css';
import './styles/admin-support-modules-refinement.css';
import './styles/app-shell-consistency.css';
import './styles/modal-form-consistency.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <TableEnhancements />
  </StrictMode>,
);
