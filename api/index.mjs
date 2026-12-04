let cachedApp = null;

async function getApp() {
  if (cachedApp) return cachedApp;
  const mod = await import('./_app.mjs');
  const candidate = mod.default;
  cachedApp =
    typeof candidate === 'function' && candidate.name === 'createApp'
      ? candidate()
      : candidate;
  return cachedApp;
}

export default async function handler(req, res) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (err) {
    console.error('Vercel serverless bootstrap error:', err);
    if (res.headersSent) return;
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Serverless function failed to initialize.',
        code: err && typeof err === 'object' ? err.code : undefined,
      })
    );
  }
}
