import { handleGetChecksum } from '../../src/server/mongoBackend';

export default async function handler(req: any, res: any) {
  try {
    return await handleGetChecksum(req, res);
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.end(
      JSON.stringify({
        v: 4,
        mongoConnected: false,
        error: `Serverless checksum failure: ${err?.message || String(err)}`,
      })
    );
  }
}
