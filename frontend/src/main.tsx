import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import './styles/index.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <div className="logos-atmosphere">
          <div className="logos-blob logos-blob-a" />
          <div className="logos-blob logos-blob-b" />
          <div className="logos-blob logos-blob-c" />
        </div>
        <div className="logos-grain" />
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
