import { onlineManager } from '@tanstack/react-query';
import { useOutbox, flush } from '@/lib/outbox';

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;
const ok = { ok: true, status: 200, json: async () => ({}) } as unknown as Response;
const item = (id: string) => ({ id, path: '/conversations/c1/messages', body: { body: 'سلام', clientId: id }, kind: 'message' as const, conversationId: 'c1', createdAt: '2026-01-01' });

beforeEach(() => { fetchMock.mockReset(); useOutbox.setState({ items: [] }); });

test('keeps messages queued while offline and sends them when back online', async () => {
  onlineManager.setOnline(false);
  useOutbox.getState().add(item('m1'));
  await flush();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(useOutbox.getState().items).toHaveLength(1);
  fetchMock.mockResolvedValue(ok);
  onlineManager.setOnline(true);
  await flush();
  await new Promise((r) => setTimeout(r, 0));
  expect(useOutbox.getState().items).toHaveLength(0);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).clientId).toBe('m1');
});

test('a server rejection marks the item failed instead of retrying forever', async () => {
  onlineManager.setOnline(false);
  useOutbox.getState().add(item('m2'));
  fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: 'blocked', message: 'لا يمكنك المراسلة' }) } as unknown as Response);
  onlineManager.setOnline(true);
  await flush(); await new Promise((r) => setTimeout(r, 0));
  expect(useOutbox.getState().items[0].failed).toBe('لا يمكنك المراسلة');
});
