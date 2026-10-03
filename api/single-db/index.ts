import { handleGetSingleDb } from '../../src/server/mongoBackend';

export default async function handler(req: any, res: any) {
  return handleGetSingleDb(req, res);
}
