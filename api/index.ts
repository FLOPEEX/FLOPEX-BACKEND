// Vercel serverless entrypoint. Unlike src/server.ts (used for Render/local,
// a normal long-running process with app.listen()), Vercel's Node runtime
// wants a request handler — an Express app is one, so exporting it directly
// is enough. Routing every path here (not just /api/*) is handled by the
// rewrite in vercel.json.
import { app } from "../src/app";

export default app;
