import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { api, ApiError, fieldErrors } from '@/lib/api';
import { useSession } from '@/lib/session';

const json = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;
const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;
const tokens = { accessToken: 'a1', refreshToken: 'r1', expiresIn: 900 };

beforeEach(async () => { fetchMock.mockReset(); await useSession.getState().signOut(); await AsyncStorage.clear(); });

test('tokens are stored in SecureStore, never AsyncStorage', async () => {
  await useSession.getState().setTokens(tokens);
  expect((SecureStore as unknown as { __store: Map<string, string> }).__store.get('abutair.tokens.v1')).toContain('r1');
  expect(await AsyncStorage.getAllKeys()).toHaveLength(0);
});

test('sends bearer token and parses JSON', async () => {
  await useSession.getState().setTokens(tokens);
  fetchMock.mockResolvedValueOnce(json(200, { ok: 1 }));
  expect(await api('/me')).toEqual({ ok: 1 });
  expect(fetchMock.mock.calls[0][1].headers.authorization).toBe('Bearer a1');
});

test('refreshes once on 401 then retries with the new token', async () => {
  await useSession.getState().setTokens(tokens);
  fetchMock
    .mockResolvedValueOnce(json(401, { error: 'unauthorized' }))
    .mockResolvedValueOnce(json(200, { tokens: { ...tokens, accessToken: 'a2', refreshToken: 'r2' } }))
    .mockResolvedValueOnce(json(200, { id: 'u1' }));
  expect(await api('/me')).toEqual({ id: 'u1' });
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(fetchMock.mock.calls[2][1].headers.authorization).toBe('Bearer a2');
});

test('a rejected refresh signs the user out', async () => {
  await useSession.getState().setTokens(tokens);
  fetchMock.mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(401, {}));
  await expect(api('/me')).rejects.toBeInstanceOf(ApiError);
  expect(useSession.getState().tokens).toBeNull();
});

test('network failure becomes an offline ApiError in Arabic', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  const e = await api('/me').catch((x: ApiError) => x) as ApiError;
  expect(e).toBeInstanceOf(ApiError); expect(e.offline).toBe(true); expect(e.message).toMatch(/اتصال/);
});

test('server field errors are passed through for inline display', async () => {
  fetchMock.mockResolvedValueOnce(json(400, { error: 'validation', message: 'تحقق من الحقول', fields: { phone: 'رقم الجوال غير صالح' } }));
  const e = await api('/auth/otp/start', { body: { phone: 'x' } }).catch((x: ApiError) => x) as ApiError;
  expect(e.status).toBe(400); expect(fieldErrors(e)).toEqual({ phone: 'رقم الجوال غير صالح' });
});
