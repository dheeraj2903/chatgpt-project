import axios from "axios";
import { toast } from "react-toastify";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/",
  withCredentials: true,
});

// Multiple parallel 401 aane par baar-baar toast na dikhe isliye guard lagaya hai
let sessionToastShown = false;

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const wasLoggedIn = localStorage.getItem("wasLoggedIn");

      // Sirf tab toast dikhate hain jab user sach me logged in tha (guest 401 ignore karte hain)
      if (wasLoggedIn && !sessionToastShown) {
        toast.error("Session expired. Please login again.");
        sessionToastShown = true;
      }
    }

    return Promise.reject(error);
  }
);

export default api;
