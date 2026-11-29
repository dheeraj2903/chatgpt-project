import express from "express";
import cookieParser from "cookie-parser";
import cors from 'cors';
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "path";
import { fileURLToPath } from "url";

/* Routes */
import authRoute from "./routes/auth.routes.js"
import chatRoutes from "./routes/chat.routes.js";
import errorHandler from "./middlewares/error.middleware.js";


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set("trust proxy", 1);

/* Using Middlewares */
app.use(helmet());

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  "https://chatgpt-project-duvl.onrender.com"
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true
}));

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '../public')))

/* Health Check (before rate limiters) */
app.get("/api/health", (req, res) =>
  res.status(200).json({ status: "ok", timestamp: Date.now() })
);

/* Rate Limiters */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many auth requests, please try again later." },
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please try again later." },
});

app.use("/api/auth", authLimiter);
app.use("/api", apiLimiter);

/* Using Routes */
app.use('/api/auth', authRoute)
app.use('/api/chat', chatRoutes)

app.use((req, res, next) => {
  if (req.method === "GET") {
    return res.sendFile(path.join(__dirname, "../public/index.html"));
  }
  next();
});

app.use(errorHandler);

export default app;