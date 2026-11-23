import { createApp } from "../server/app.js";

// vercel.json rewrites /api/v1/* requests to this shared Express handler.
export default createApp();
