import { handleGetChecksum } from '../../src/server/mongoBackend';

export default async function handler(req: any, res: any) {
  return handleGetChecksum(req, res);
}
