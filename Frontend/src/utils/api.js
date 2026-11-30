import axios from "axios";
import { toast } from "react-toastify";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/",
  withCredentials: true,
});

// Guard flag prevents duplicate toast spam when multiple parallel requests return 401
let sessionToastShown = false;

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const wasLoggedIn = localStorage.getItem("wasLoggedIn");

      // Only notify if the user actually had an active session (ignore expected guest 401s)
      if (wasLoggedIn && !sessionToastShown) {
        toast.error("Session expired. Please login again.");
        sessionToastShown = true;
      }
    }

    return Promise.reject(error);
  }
);

export default api;
