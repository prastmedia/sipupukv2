type ParseRequest = { id: number; text: string };
type ParseResponse = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ParseRequest>) => void) | null;
  postMessage: (message: ParseResponse) => void;
};

workerScope.onmessage = (event) => {
  const { id, text } = event.data;
  try {
    workerScope.postMessage({ id, ok: true, value: JSON.parse(text) });
  } catch (error) {
    workerScope.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : 'JSON tidak valid.',
    });
  }
};
