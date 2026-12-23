import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthPage } from "./components/AuthPage";
import { ChatPage } from "./components/ChatPage";
import { clearStoredToken, getMe, getStoredToken } from "./lib/api";
import type { User } from "./types";

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    if (!getStoredToken()) {
      setUser(null);
      return;
    }
    getMe()
      .then(setUser)
      .catch(() => {
        clearStoredToken();
        setUser(null);
      });
  }, []);

  function handleAuthenticated(nextUser: User) {
    setUser(nextUser);
  }

  function handleLogout() {
    clearStoredToken();
    setUser(null);
  }

  if (user === undefined) {
    return (
      <main className="app-loading">
        <span className="brand-mark">D</span>
        <p>正在载入 DeepSeek Chat…</p>
      </main>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate to="/chat" replace />
            ) : (
              <AuthPage mode="login" onAuthenticated={handleAuthenticated} />
            )
          }
        />
        <Route
          path="/register"
          element={
            user ? (
              <Navigate to="/chat" replace />
            ) : (
              <AuthPage mode="register" onAuthenticated={handleAuthenticated} />
            )
          }
        />
        <Route
          path="/chat"
          element={
            user ? (
              <ChatPage user={user} onLogout={handleLogout} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="*"
          element={<Navigate to={user ? "/chat" : "/login"} replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}

