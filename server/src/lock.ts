// Sérialise les cycles lecture → modification → écriture sur le DataStore,
// pour que deux requêtes simultanées ne s'écrasent pas.
let chain: Promise<unknown> = Promise.resolve();

export function withLock<T>(task: () => Promise<T>): Promise<T> {
  const result = chain.then(task, task);
  chain = result.catch(() => undefined);
  return result;
}
