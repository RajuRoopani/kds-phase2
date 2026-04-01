import { describe, it, expect } from 'vitest';

const STUB_BACKEND_URL = 'ws://localhost:8081';

function waitForMessage<T = any>(
  ws: WebSocket,
  messageType: string,
  timeoutMs: number = 3000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timeout waiting for ${messageType} (${timeoutMs}ms)`));
    }, timeoutMs);

    const handler = (event: MessageEvent) => {
      try {
        const msg = JSON.parse(event.data.toString());
        if (msg.type === messageType) {
          clearTimeout(timeout);
          ws.removeEventListener('message', handler);
          resolve(msg as T);
        }
      } catch (error) {
        // Ignore parse errors
      }
    };

    ws.addEventListener('message', handler);
  });
}

async function createConnection(url: string = STUB_BACKEND_URL): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Failed to connect to ${url} within 5 seconds`));
    }, 5000);

    const ws = new WebSocket(url);

    ws.addEventListener('open', () => {
      clearTimeout(timeout);
      resolve(ws);
    });

    ws.addEventListener('error', (error) => {
      clearTimeout(timeout);
      reject(new Error(`WebSocket error: ${error}`));
    });
  });
}

function closeConnection(ws: WebSocket): Promise<void> {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.addEventListener('close', () => resolve());
      ws.close();
    } else {
      resolve();
    }
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getOrderIds(orders: any[]): string[] {
  return orders.map((o) => o.orderId);
}

function hasDuplicates(ids: string[]): boolean {
  return new Set(ids).size !== ids.length;
}

describe('AC2: State Consistency After Reconnect', () => {
  it('should connect to stub backend and receive STATE_SYNC', async () => {
    const ws = await createConnection();
    const stateSync = await waitForMessage(ws, 'STATE_SYNC');
    expect(stateSync).toBeDefined();
    expect(stateSync.type).toBe('STATE_SYNC');
    expect(Array.isArray(stateSync.orders)).toBe(true);
    expect(stateSync.orders.length).toBeGreaterThan(0);
    expect(typeof stateSync.timestamp).toBe('number');
    await closeConnection(ws);
  }, { timeout: 10000 });

  it('should have valid order structure in STATE_SYNC', async () => {
    const ws = await createConnection();
    const stateSync = await waitForMessage(ws, 'STATE_SYNC');
    const { orders } = stateSync;
    expect(orders.length).toBe(5);
    orders.forEach((order: any) => {
      expect(order.orderId).toBeDefined();
      expect(typeof order.orderId).toBe('string');
      expect(order.customerName).toBeDefined();
      expect(typeof order.customerName).toBe('string');
      expect(order.status).toBeDefined();
      expect(['Received', 'Preparing', 'Ready', 'Completed', 'Cancelled']).toContain(order.status);
      expect(Array.isArray(order.items)).toBe(true);
      expect(typeof order.createdAt).toBe('number');
      expect(typeof order.updatedAt).toBe('number');
      expect(typeof order.timestamp).toBe('number');
    });
    await closeConnection(ws);
  }, { timeout: 10000 });

  it('should have 5 sample orders in initial state', async () => {
    const ws = await createConnection();
    const stateSync = await waitForMessage(ws, 'STATE_SYNC');
    expect(stateSync.orders.length).toBe(5);
    const orderIds = getOrderIds(stateSync.orders);
    expect(orderIds).toContain('order-001');
    expect(orderIds).toContain('order-002');
    expect(orderIds).toContain('order-003');
    expect(orderIds).toContain('order-004');
    expect(orderIds).toContain('order-005');
    await closeConnection(ws);
  }, { timeout: 10000 });

  it('should broadcast ORDER_UPDATE on auto-transitions', async () => {
    const ws = await createConnection();
    await waitForMessage(ws, 'STATE_SYNC', 3000);
    const update = await waitForMessage(ws, 'ORDER_UPDATE', 12000);
    expect(update.type).toBe('ORDER_UPDATE');
    expect(update.orderId).toBeDefined();
    expect(typeof update.orderId).toBe('string');
    expect(['Received', 'Preparing', 'Ready', 'Completed', 'Cancelled']).toContain(update.status);
    expect(typeof update.timestamp).toBe('number');
    await closeConnection(ws);
  }, { timeout: 15000 });

  it('should not have duplicate orderIds in STATE_SYNC', async () => {
    const ws = await createConnection();
    const stateSync = await waitForMessage(ws, 'STATE_SYNC');
    const orderIds = getOrderIds(stateSync.orders);
    expect(hasDuplicates(orderIds)).toBe(false);
    expect(new Set(orderIds).size).toBe(5);
    await closeConnection(ws);
  }, { timeout: 10000 });

  it('should receive fresh STATE_SYNC after reconnect', async () => {
    const client1 = await createConnection();
    const state1 = await waitForMessage(client1, 'STATE_SYNC');
    expect(state1.orders.length).toBe(5);
    const initialOrderIds = getOrderIds(state1.orders);
    await sleep(8000);
    await closeConnection(client1);
    await sleep(500);
    const client2 = await createConnection();
    const state2 = await waitForMessage(client2, 'STATE_SYNC', 5000);
    expect(state2.orders.length).toBe(5);
    const reconnectOrderIds = getOrderIds(state2.orders);
    expect(new Set(reconnectOrderIds).size).toBe(5);
    expect(hasDuplicates(reconnectOrderIds)).toBe(false);
    expect(reconnectOrderIds.sort()).toEqual(initialOrderIds.sort());
    await closeConnection(client2);
  }, { timeout: 25000 });

  it('should have no duplicate orders after reconnect', async () => {
    const client1 = await createConnection();
    const state1 = await waitForMessage(client1, 'STATE_SYNC');
    const ids1 = getOrderIds(state1.orders);
    expect(new Set(ids1).size).toBe(5);
    await sleep(7000);
    await closeConnection(client1);
    await sleep(500);
    const client2 = await createConnection();
    const state2 = await waitForMessage(client2, 'STATE_SYNC', 5000);
    const ids2 = getOrderIds(state2.orders);
    expect(new Set(ids2).size).toBe(5);
    expect(hasDuplicates(ids2)).toBe(false);
    expect(state2.orders.length).toBe(5);
    await closeConnection(client2);
  }, { timeout: 25000 });

  it('should maintain consistent state across multiple reconnects', async () => {
    const stateCounts: number[] = [];
    const allOrderIds: Set<string> = new Set();

    const client1 = await createConnection();
    const state1 = await waitForMessage(client1, 'STATE_SYNC');
    stateCounts.push(state1.orders.length);
    state1.orders.forEach((o: any) => allOrderIds.add(o.orderId));
    await sleep(5000);
    await closeConnection(client1);
    await sleep(300);

    const client2 = await createConnection();
    const state2 = await waitForMessage(client2, 'STATE_SYNC', 5000);
    stateCounts.push(state2.orders.length);
    state2.orders.forEach((o: any) => allOrderIds.add(o.orderId));
    await sleep(5000);
    await closeConnection(client2);
    await sleep(300);

    const client3 = await createConnection();
    const state3 = await waitForMessage(client3, 'STATE_SYNC', 5000);
    stateCounts.push(state3.orders.length);
    state3.orders.forEach((o: any) => allOrderIds.add(o.orderId));

    expect(stateCounts[0]).toBe(5);
    expect(stateCounts[1]).toBe(5);
    expect(stateCounts[2]).toBe(5);
    expect(allOrderIds.size).toBe(5);

    await closeConnection(client3);
  }, { timeout: 30000 });

  it('should confirm user action and broadcast ORDER_UPDATE', async () => {
    const ws = await createConnection();
    const stateSync = await waitForMessage(ws, 'STATE_SYNC');
    const receivedOrder = stateSync.orders.find((o: any) => o.status === 'Received');

    if (!receivedOrder) {
      await closeConnection(ws);
      return;
    }

    const orderId = receivedOrder.orderId;
    const requestId = `req-${Date.now()}-${Math.random()}`;

    const actionMsg = {
      type: 'ACTION',
      requestId,
      orderId,
      action: 'ACCEPT',
      timestamp: Date.now(),
    };

    ws.send(JSON.stringify(actionMsg));
    const confirmation = await waitForMessage(ws, 'CONFIRMATION', 3000);

    expect(confirmation.type).toBe('CONFIRMATION');
    expect(confirmation.requestId).toBe(requestId);
    expect(confirmation.orderId).toBe(orderId);
    expect(confirmation.action).toBe('ACCEPT');
    expect(confirmation.success).toBe(true);
    expect(typeof confirmation.timestamp).toBe('number');

    const update = await waitForMessage(ws, 'ORDER_UPDATE', 3000);
    expect(update.orderId).toBe(orderId);
    expect(update.status).toBe('Preparing');

    await closeConnection(ws);
  }, { timeout: 15000 });

  it('should return error CONFIRMATION for invalid orderId', async () => {
    const ws = await createConnection();
    await waitForMessage(ws, 'STATE_SYNC');
    const requestId = `req-invalid-${Date.now()}`;
    const actionMsg = {
      type: 'ACTION',
      requestId,
      orderId: 'order-nonexistent-xyz',
      action: 'ACCEPT',
      timestamp: Date.now(),
    };

    ws.send(JSON.stringify(actionMsg));
    const confirmation = await waitForMessage(ws, 'CONFIRMATION', 3000);

    expect(confirmation.type).toBe('CONFIRMATION');
    expect(confirmation.requestId).toBe(requestId);
    expect(confirmation.success).toBe(false);
    expect(confirmation.reason).toBeDefined();
    expect(typeof confirmation.reason).toBe('string');

    await closeConnection(ws);
  }, { timeout: 10000 });

  it('should send ERROR message for invalid JSON', async () => {
    const ws = await createConnection();
    await waitForMessage(ws, 'STATE_SYNC');
    ws.send('{invalid json}');
    const errorMsg = await waitForMessage(ws, 'ERROR', 3000);
    expect(errorMsg.type).toBe('ERROR');
    expect(errorMsg.code).toBeDefined();
    expect(errorMsg.reason).toBeDefined();
    expect(typeof errorMsg.timestamp).toBe('number');
    await closeConnection(ws);
  }, { timeout: 10000 });

  it('should have valid unix millisecond timestamps in all messages', async () => {
    const ws = await createConnection();
    const stateSync = await waitForMessage(ws, 'STATE_SYNC');
    expect(typeof stateSync.timestamp).toBe('number');
    expect(stateSync.timestamp).toBeGreaterThan(1000000000000);
    expect(stateSync.timestamp).toBeLessThan(Date.now() + 10000);
    stateSync.orders.forEach((order: any) => {
      expect(typeof order.createdAt).toBe('number');
      expect(typeof order.updatedAt).toBe('number');
      expect(typeof order.timestamp).toBe('number');
      expect(order.createdAt).toBeGreaterThan(1000000000000);
      expect(order.updatedAt).toBeGreaterThan(1000000000000);
      expect(order.timestamp).toBeGreaterThan(1000000000000);
      expect(order.createdAt).toBeLessThanOrEqual(order.updatedAt);
    });
    await closeConnection(ws);
  }, { timeout: 10000 });

  it('should handle rapid connect/disconnect cycles', async () => {
    const stateSnapshots: any[] = [];
    for (let i = 0; i < 3; i++) {
      const ws = await createConnection();
      const state = await waitForMessage(ws, 'STATE_SYNC', 5000);
      stateSnapshots.push(state);
      await closeConnection(ws);
      await sleep(200);
    }
    stateSnapshots.forEach((snapshot) => {
      expect(snapshot.orders.length).toBe(5);
      expect(hasDuplicates(getOrderIds(snapshot.orders))).toBe(false);
    });
  }, { timeout: 20000 });

  it('should only contain valid order statuses', async () => {
    const ws = await createConnection();
    const stateSync = await waitForMessage(ws, 'STATE_SYNC');
    const validStatuses = ['Received', 'Preparing', 'Ready', 'Completed', 'Cancelled'];
    stateSync.orders.forEach((order: any) => {
      expect(validStatuses).toContain(order.status);
    });
    await closeConnection(ws);
  }, { timeout: 10000 });

  it('should have valid items in all orders', async () => {
    const ws = await createConnection();
    const stateSync = await waitForMessage(ws, 'STATE_SYNC');
    stateSync.orders.forEach((order: any) => {
      expect(Array.isArray(order.items)).toBe(true);
      expect(order.items.length).toBeGreaterThan(0);
      order.items.forEach((item: any) => {
        expect(typeof item.itemId).toBe('string');
        expect(typeof item.name).toBe('string');
        expect(typeof item.quantity).toBe('number');
        expect(item.quantity).toBeGreaterThan(0);
      });
    });
    await closeConnection(ws);
  }, { timeout: 10000 });
});
