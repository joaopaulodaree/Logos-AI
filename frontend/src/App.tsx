import { Routes, Route, Navigate } from 'react-router-dom';
import { LoginPage } from './pages/LoginPage';
import { ChatPage } from './pages/ChatPage';
import { SettingsPage } from './pages/SettingsPage';
import { GenerateDashboardReplayPage } from './pages/GenerateDashboardReplayPage';
import { PrivateRoute } from './components/auth/PrivateRoute';
import { ChatProvider } from './contexts/ChatContext';
import './styles/App.css';

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/replay/generate-dashboard" element={<GenerateDashboardReplayPage />} />
      <Route
        path="/"
        element={
          <PrivateRoute>
            <ChatProvider>
              <ChatPage />
            </ChatProvider>
          </PrivateRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <PrivateRoute>
            <ChatProvider>
              <SettingsPage />
            </ChatProvider>
          </PrivateRoute>
        }
      />
      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
