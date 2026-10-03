import { handlePushInit } from '../../src/server/mongoBackend';

export default async function handler(req: any, res: any) {
  return handlePushInit(req, res);
}
