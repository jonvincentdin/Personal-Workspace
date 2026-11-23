import { createApp } from "../../server/app.js";

// Vercel routes /api/v1/* requests through the existing Express API.
// Keep the app factory shared with the local Node server.
export default createApp();
