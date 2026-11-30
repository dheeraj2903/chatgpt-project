import { useEffect } from "react";
import './App.scss'
import AppRoutes from './AppRoutes'
import { ToastContainer } from "react-toastify";
import { Check, AlertCircle, Info } from "lucide-react";
import "react-toastify/dist/ReactToastify.css";

function App() {
  // Ping /api/health on mount to wake sleeping free-tier backend instances early
  useEffect(() => {
    const baseUrl = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
    fetch(`${baseUrl}/api/health`).catch(() => {});
  }, []);

  return (
    <>
      <AppRoutes />
      <ToastContainer
        position="top-right"
        autoClose={2400}
        hideProgressBar
        closeButton={false}
        newestOnTop
        theme="dark"
        icon={({ type }) => {
          if (type === "error") {
            return (
              <span className="aurora-toast-badge error" aria-hidden="true">
                <AlertCircle size={13} />
              </span>
            );
          }
          if (type === "info") {
            return (
              <span className="aurora-toast-badge info" aria-hidden="true">
                <Info size={13} />
              </span>
            );
          }
          return (
            <span className="aurora-toast-badge success" aria-hidden="true">
              <Check size={13} />
            </span>
          );
        }}
      />
    </>
  );
}

export default App;
