import { handleCommit } from '../../src/server/mongoBackend';

export default async function handler(req: any, res: any) {
  return handleCommit(req, res);
}
