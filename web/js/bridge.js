// Talking to the Mac app around this page. In a normal browser there is none, and pages say so where it matters.
const port = window.webkit?.messageHandlers?.homebase;
export const inApp = !!port;
export async function call(op, args = {}) {
  if (!port) throw new Error('That only works in the Homebase app');
  const said = await port.postMessage({op, ...args}), got = typeof said === 'string' ? JSON.parse(said) : said;  // an app from before an update answers with an object
  if (got?.error) throw new Error(got.error);
  return got;
}
