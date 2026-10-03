import { handlePushFinalize } from '../../src/server/mongoBackend';

export default async function handler(req: any, res: any) {
  try {
    return await handlePushFinalize(req, res);
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.end(
      JSON.stringify({
        ok: false,
        error: `Serverless push-finalize failure: ${err?.message || String(err)}`,
      })
    );
  }
}
