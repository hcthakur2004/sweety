export async function request(path, { token, method = 'GET', data, signal } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch('/api' + path, { method, headers, body: JSON.stringify(data), signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not connect to Sweety. Please try again.');
  }
  if (response.status === 204) return;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error ?? 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return body;
}
