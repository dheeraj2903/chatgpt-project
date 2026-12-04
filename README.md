# Aurora AI

A full-stack conversational AI assistant built with React, Express, Socket.IO, MongoDB, Pinecone, Groq / OpenRouter, and Cloudflare Workers AI.

**Live Demo:** [https://chatgpt-project-duvl.onrender.com](https://chatgpt-project-duvl.onrender.com)

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, Redux Toolkit, SCSS, Socket.IO Client, React Markdown |
| **Backend** | Node.js, Express, Socket.IO, JWT (`httpOnly` Cookies), Express Validator |
| **AI & Memory** | OpenAI SDK (Groq + OpenRouter fallback), `@google/genai` (768-dim Embeddings), Pinecone Vector DB, Cloudflare Workers AI (FLUX) |
| **Database & Storage** | MongoDB (Mongoose), ImageKit |
| **Testing & Security** | Jest, Supertest, Helmet, Express Rate Limit |

---

## Project Structure

```text
Aurora-Ai-Project/
├── Backend/
│   ├── src/
│   │   ├── controllers/   # Auth and chat REST handlers
│   │   ├── middlewares/   # JWT auth, rate limiters, validation, error handler
│   │   ├── models/        # Mongoose schemas (User, Chat, Message, Note)
│   │   ├── routes/        # REST API endpoints + /api/health
│   │   ├── services/      # LLM orchestration, agent tools, Pinecone memory
│   │   ├── sockets/       # Real-time Socket.IO streaming & memory helpers
│   │   └── utils/         # ApiError, asyncHandler, smart title sanitizer, OTP email
│   └── tests/             # Jest & Supertest API/health test suites
└── Frontend/
    └── src/               # React UI, Redux slices, SCSS themes, and Socket client
```

---

## Core Features

- **Real-Time Socket.IO Streaming** — Smooth character-paced response streaming with live tool-execution status indicators and abort support.
- **Short-Term & Long-Term Memory** — MongoDB conversation history paired with Pinecone vector embeddings for semantic cross-session recall.
- **Live Web Search Grounding** — Groq `browser_search` for live web, news, and URL queries.
- **Agent Tools (`generate_image`, `save_note`, `get_notes`)** — Function-calling tools enabled by default for persistent MongoDB notes and image generation.
- **Image Generation** — Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`) + ImageKit hosting (with inline base64 PNG fallback if ImageKit is unavailable) and a dedicated `Image` mode pill.
- **PDF & Image Analysis** — Upload and analyze PDF documents or images directly in chat.
- **Voice I/O** — Browser speech-to-text input and text-to-speech playback.
- **OTP Password Reset** — Email-based one-time passcode verification for secure account recovery.

---

## Security & Architecture

- **`httpOnly` JWT Cookies** — Stateless authentication stored in `httpOnly`, `SameSite` cookies.
- **Helmet** — Secure HTTP response headers enabled across all routes.
- **Rate Limiting (`express-rate-limit`)** — Dedicated auth and API limiters configured with `app.set("trust proxy", 1)` for reverse-proxy deployments.
- **Input Validation (`express-validator`)** — Schema-validated request payloads with structured error responses.
- **Global `ApiError` Middleware** — Centralized error handling for operational errors, JWT failures, and unexpected exceptions.
- **Zero-Bloat Native SDK Orchestration** — Direct `@google/genai` function calling and streaming without heavy framework abstractions.

---

## Local Setup

### Prerequisites
- Node.js 18+
- MongoDB instance
- API keys for Gemini, Pinecone, and (optionally) Cloudflare AI, ImageKit, and email delivery

### 1. Clone & Install

```bash
# Backend
cd Backend
npm install

# Frontend
cd ../Frontend
npm install
```

### 2. Configure Environment Variables

Create `Backend/.env`:

```env
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
GROQ_API_KEY=your_groq_api_key
OPENROUTER_API_KEY=your_openrouter_api_key   # optional fallback
GEMINI_API_KEY=your_google_gemini_api_key    # used for 768-dim Pinecone embeddings
PINECONE_API_KEY=your_pinecone_api_key

# Image Generation (optional — falls back to inline base64 PNG if ImageKit is omitted)
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
IMAGEKIT_PRIVATE_KEY=your_imagekit_private_key

# Email / OTP Password Reset (Nodemailer or Resend)
EMAIL_USER=your_smtp_email
EMAIL_PASS=your_smtp_app_password
RESEND_API_KEY=your_resend_api_key
RESEND_FROM_EMAIL=onboarding@resend.dev

NODE_ENV=development
```

### 3. Run Locally

```bash
# Start Backend (from Backend/)
npm run dev

# Start Frontend (from Frontend/)
npm run dev
```

### 4. Run Tests & Production Build

```bash
# Backend unit & health tests
cd Backend
npm test

# Frontend production build
cd ../Frontend
npm run build
```