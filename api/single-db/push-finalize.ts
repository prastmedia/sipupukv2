import { handlePushFinalize } from '../../src/server/mongoBackend';

export default async function handler(req: any, res: any) {
  return handlePushFinalize(req, res);
}
