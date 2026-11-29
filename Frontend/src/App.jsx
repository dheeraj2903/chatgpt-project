import { useEffect } from "react";
import './App.scss'
import AppRoutes from './AppRoutes'
import { ToastContainer } from "react-toastify";
import { Check, AlertCircle, Info } from "lucide-react";
import "react-toastify/dist/ReactToastify.css";

function App() {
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
          if (type === "error") return <AlertCircle size={15} className="aurora-toast-icon error" />;
          if (type === "info") return <Info size={15} className="aurora-toast-icon" />;
          return <Check size={15} className="aurora-toast-icon" />;
        }}
      />
    </>
  );
}

export default App;
