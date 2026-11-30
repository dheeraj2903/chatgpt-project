import { Navigate } from "react-router-dom";

const GuestRoute = ({ user, children }) => {
  // Block login/register only when actively logged in
  if (user && localStorage.getItem("wasLoggedIn")) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export default GuestRoute;
