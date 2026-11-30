import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import Home from "./pages/Home";
import Register from "./pages/Register";
import Login from "./pages/Login";

import GuestRoute from "./components/auth/GuestRoute";
import api from "./utils/api";

const AppRoutes = () => {
  const [user, setUser] = useState(undefined);
  // undefined = checking session
  // null = guest
  // object = logged in

  useEffect(() => {
    const wasLoggedIn = localStorage.getItem("wasLoggedIn");

    // Skip session check for first-time visitors to avoid unnecessary 401s
    if (!wasLoggedIn) {
      setUser(null);
      return;
    }

    api
      .get("/api/auth/me", { withCredentials: true })
      .then((res) => {
        setUser(res.data.user);
      })
      .catch(() => {
        setUser(null);
        localStorage.removeItem("wasLoggedIn");
      });
  }, []);

  // Loader while checking session
  if (user === undefined) {
    return <div style={{ padding: 20 }}>Checking session...</div>;
  }

  return (
    <BrowserRouter>
      <Routes>
        {/* Home always accessible */}
        <Route path="/" element={<Home onUserChange={setUser} />} />

        {/* Guest only pages */}
        <Route
          path="/login"
          element={
            <GuestRoute user={user}>
              <Login />
            </GuestRoute>
          }
        />

        <Route
          path="/register"
          element={
            <GuestRoute user={user}>
              <Register />
            </GuestRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  );
};

export default AppRoutes;
