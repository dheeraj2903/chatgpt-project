import { Navigate } from "react-router-dom";

const GuestRoute = ({ user, children }) => {
  // Agar logged in hai → login/register block
  if (user) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export default GuestRoute;
