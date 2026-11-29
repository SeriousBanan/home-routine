import { CssBaseline, ThemeProvider } from '@mui/material';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AuthProvider from './api/auth';
import BoardProvider from './api/board';
import Layout from './components/Layout';
import SnackbarProvider from './components/Snackbar';
import Admin from './pages/Admin';
import Board from './pages/Board';
import Join from './pages/Join';
import Login from './pages/Login';
import Register from './pages/Register';
import Settings from './pages/Settings';
import TaskDetail from './pages/TaskDetail';
import { theme } from './theme';

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <SnackbarProvider>
        <BrowserRouter>
          <AuthProvider>
            <BoardProvider>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/join/:token" element={<Join />} />
                <Route element={<Layout />}>
                  <Route path="/" element={<Board />} />
                  <Route path="/task/:id" element={<TaskDetail />} />
                  <Route path="/admin" element={<Admin />} />
                  <Route path="/settings" element={<Settings />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BoardProvider>
          </AuthProvider>
        </BrowserRouter>
      </SnackbarProvider>
    </ThemeProvider>
  );
}
