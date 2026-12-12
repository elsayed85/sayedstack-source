import { createAskClient } from './client';
import { publicConfig } from '../config';
import { session } from '../auth';
export const browserApi = createAskClient(publicConfig.apiUrl, async (input, init) => {
  const request = new Request(input, init);
  const copy = request.clone();
  await session()
    .start()
    .catch(() => null);
  let token = await session().token();
  const send = (original: Request) => {
    const headers = new Headers(original.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(
      new Request(original, { headers, referrerPolicy: 'no-referrer', cache: 'no-store' }),
    );
  };
  const response = await send(request);
  if (response.status === 401 && token) {
    token = await session().refresh();
    if (token) return send(copy);
  }
  return response;
});
