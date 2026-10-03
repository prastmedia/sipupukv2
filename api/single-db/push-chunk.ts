import { handlePushChunk } from '../../src/server/mongoBackend';

export default async function handler(req: any, res: any) {
  return handlePushChunk(req, res);
}
