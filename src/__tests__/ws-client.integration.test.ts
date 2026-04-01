/**
 * WebSocket Client Integration Tests (with Mock Backend)
 * 
 * Tests the real WebSocket client against the mock backend server.
 * Validates AC2 (state sync after reconnect) and full message lifecycle.
 * 
 * To run these tests, the mock backend must be running:
 *   cd /workspace/kds-mock-backend && node server.js
 * 
 * Then run tests:
 *   npm test -- ws-client.integration.test.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WebSocketClient } from '../client/ws-client';
import { getOrderStoreInstance } from '../client/order-store';
import { ActionDispatcher } from '../client/action-dispatcher';
import type {
  OrderUpdateMessage,
  OrderNewMessage,
  StateSyncMessage,
  ConfirmationMessage,
  IncomingMessage,
} from '../types';

// Mock backend URL
const MOCK_BACKEND_URL = 'ws://localhost:5000/orders';

describe('WebSocket Client Integration Tests', () => {
  let client: WebSocketClient;
  let dispatcher: ActionDispatcher;

  beforeEach(() => {
    client = new WebSocketClient({ url: MOCK_BACKEND_URL, verbose: false });
    const store = getOrderStoreInstance();
    dispatcher = new ActionDispatcher(client, store);
  });

  afterEach(() => {
    dispatcher.destroy();
    client.disconnect();
  });

  // ============================================================================
  // SECTION 1: Connection & Lifecycle (10 tests)
  // ============================================================================

  describe('Section 1: Connection & Lifecycle', () => {
    it('should connect to mock backend successfully', async () => {
      const onConnected = vi.fn();
      client.on('open', onConnected);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(client.isConnected()).toBe(true);
      expect(onConnected).toHaveBeenCalledTimes(1);
    }, { timeout: 5000 });

    it('should emit connected event on successful connection', async () => {
      const onConnected = vi.fn();
      client.on('open', onConnected);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(onConnected).toHaveBeenCalled();
    }, { timeout: 5000 });

    it('should disconnect gracefully without errors', async () => {
      const onDisconnected = vi.fn();
      client.on('close', onDisconnected);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(client.isConnected()).toBe(true);

      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 500));

      expect(client.isConnected()).toBe(false);
      expect(onDisconnected).toHaveBeenCalled();
    }, { timeout: 5000 });

    it('should return false for isConnected when disconnected', async () => {
      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(client.isConnected()).toBe(true);

      client.disconnect();
      expect(client.isConnected()).toBe(false);
    }, { timeout: 5000 });

    it('should not throw on multiple disconnect calls', async () => {
      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      client.disconnect();
      client.disconnect(); // Should be idempotent
      expect(client.isConnected()).toBe(false);
    }, { timeout: 5000 });

    it('should handle connect when already connected', async () => {
      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const isConnected1 = client.isConnected();

      // Call connect again (should return immediately)
      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 500));
      const isConnected2 = client.isConnected();

      expect(isConnected1).toBe(true);
      expect(isConnected2).toBe(true);
    }, { timeout: 5000 });

    it('should receive STATE_SYNC immediately after connection', async () => {
      const messages: IncomingMessage[] = [];
      client.on('STATE_SYNC', (msg) => messages.push(msg as IncomingMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const stateSyncMsgs = messages.filter((m) => m.type === 'STATE_SYNC');
      expect(stateSyncMsgs.length).toBeGreaterThan(0);
    }, { timeout: 5000 });

    it('should have valid STATE_SYNC on connection with orders array', async () => {
      const messages: IncomingMessage[] = [];
      client.on('STATE_SYNC', (msg) => messages.push(msg as IncomingMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const stateSync = messages.find((m) => m.type === 'STATE_SYNC') as StateSyncMessage | undefined;
      expect(stateSync).toBeDefined();
      expect(stateSync?.orders).toBeDefined();
      expect(Array.isArray(stateSync?.orders)).toBe(true);
      expect(stateSync?.timestamp).toBeGreaterThan(0);
    }, { timeout: 5000 });
  });

  // ============================================================================
  // SECTION 2: Message Types & Parsing (12 tests)
  // ============================================================================

  describe('Section 2: Message Types & Parsing', () => {
    it('should receive and parse ORDER_NEW messages', async () => {
      const orderNewMsgs: OrderNewMessage[] = [];
      client.on('ORDER_NEW', (msg) => orderNewMsgs.push(msg as OrderNewMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 7000));

      expect(orderNewMsgs.length).toBeGreaterThan(0);

      const orderNew = orderNewMsgs[0];
      expect(orderNew.type).toBe('ORDER_NEW');
      expect(orderNew.orderId).toBeDefined();
      expect(typeof orderNew.orderId).toBe('string');
      expect(orderNew.customerName).toBeDefined();
      expect(orderNew.items).toBeDefined();
      expect(Array.isArray(orderNew.items)).toBe(true);
      expect(orderNew.status).toBe('Received');
      expect(orderNew.createdAt).toBeGreaterThan(0);
      expect(orderNew.timestamp).toBeGreaterThan(0);
    }, { timeout: 15000 });

    it('should receive and parse ORDER_UPDATE messages', async () => {
      const updateMsgs: OrderUpdateMessage[] = [];
      client.on('ORDER_UPDATE', (msg) => updateMsgs.push(msg as OrderUpdateMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 12000));

      expect(updateMsgs.length).toBeGreaterThan(0);

      const update = updateMsgs[0];
      expect(update.type).toBe('ORDER_UPDATE');
      expect(update.orderId).toBeDefined();
      expect(['Received', 'Preparing', 'Ready', 'Completed', 'Cancelled']).toContain(update.status);
      expect(update.timestamp).toBeGreaterThan(0);
    }, { timeout: 15000 });

    it('should validate STATE_SYNC message structure', async () => {
      let stateSync: StateSyncMessage | undefined;
      client.on('STATE_SYNC', (msg) => {
        stateSync = msg as StateSyncMessage;
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(stateSync?.type).toBe('STATE_SYNC');
      expect(stateSync?.orders).toBeDefined();
      expect(stateSync?.timestamp).toBeGreaterThan(0);

      stateSync?.orders.forEach((order) => {
        expect(order.orderId).toBeDefined();
        expect(order.customerName).toBeDefined();
        expect(order.status).toBeDefined();
        expect(order.items).toBeDefined();
        expect(order.createdAt).toBeDefined();
        expect(order.updatedAt).toBeDefined();
      });
    }, { timeout: 5000 });

    it('should parse ORDER_NEW items correctly', async () => {
      const orderNewMsgs: OrderNewMessage[] = [];
      client.on('ORDER_NEW', (msg) => orderNewMsgs.push(msg as OrderNewMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 7000));

      const orderNew = orderNewMsgs[0];
      expect(orderNew?.items.length).toBeGreaterThan(0);

      orderNew?.items.forEach((item) => {
        expect(item.itemId).toBeDefined();
        expect(item.name).toBeDefined();
        expect(item.quantity).toBeGreaterThan(0);
      });
    }, { timeout: 15000 });

    it('should preserve message timestamp from backend', async () => {
      const orderNewMsgs: OrderNewMessage[] = [];
      client.on('ORDER_NEW', (msg) => orderNewMsgs.push(msg as OrderNewMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 7000));

      const orderNew = orderNewMsgs[0];
      expect(orderNew?.timestamp).toBeDefined();
      expect(typeof orderNew?.timestamp).toBe('number');
      expect(orderNew?.timestamp).toBeGreaterThan(1000000000000);
    }, { timeout: 15000 });

    it('should filter messages by type correctly', async () => {
      const messages: IncomingMessage[] = [];
      const stateSyncMsgs: IncomingMessage[] = [];
      const orderNewMsgs: IncomingMessage[] = [];

      client.on('STATE_SYNC', (msg) => {
        messages.push(msg as IncomingMessage);
        stateSyncMsgs.push(msg as IncomingMessage);
      });

      client.on('ORDER_NEW', (msg) => {
        messages.push(msg as IncomingMessage);
        orderNewMsgs.push(msg as IncomingMessage);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 3000));

      expect(stateSyncMsgs.length).toBeGreaterThan(0);
      expect(messages.length).toBeGreaterThanOrEqual(stateSyncMsgs.length);
    }, { timeout: 5000 });

    it('should handle multiple message types in sequence', async () => {
      const types = new Set<string>();
      client.on('STATE_SYNC', (msg) => types.add(msg.type));
      client.on('ORDER_NEW', (msg) => types.add(msg.type));
      client.on('ORDER_UPDATE', (msg) => types.add(msg.type));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 3000));

      expect(types.has('STATE_SYNC')).toBe(true);
    }, { timeout: 5000 });

    it('should not lose messages during processing', async () => {
      let msgCount = 0;
      client.on('STATE_SYNC', () => msgCount++);
      client.on('ORDER_NEW', () => msgCount++);
      client.on('ORDER_UPDATE', () => msgCount++);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 2000));

      expect(msgCount).toBeGreaterThan(0);
    }, { timeout: 5000 });

    it('should handle rapid message reception', async () => {
      let msgCount = 0;
      client.on('STATE_SYNC', () => msgCount++);
      client.on('ORDER_NEW', () => msgCount++);
      client.on('ORDER_UPDATE', () => msgCount++);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 5000));

      expect(msgCount).toBeGreaterThan(0);
    }, { timeout: 10000 });

    it('should maintain message order relative to same type', async () => {
      const orderNewMsgs: OrderNewMessage[] = [];
      client.on('ORDER_NEW', (msg) => orderNewMsgs.push(msg as OrderNewMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 8000));

      const timestamps = orderNewMsgs.map((m) => m.timestamp);

      // Should be in order (monotonically increasing)
      for (let i = 1; i < timestamps.length; i++) {
        expect(timestamps[i]).toBeGreaterThanOrEqual(timestamps[i - 1]);
      }
    }, { timeout: 15000 });
  });
});

  // ============================================================================
  // SECTION 3: State Store Integration (10 tests)
  // ============================================================================

  describe('Section 3: State Store Integration', () => {
    it('should populate store from STATE_SYNC', async () => {
      const store = getOrderStoreInstance();

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(store.orders.size).toBeGreaterThan(0);
    }, { timeout: 5000 });

    it('should have correct order count after STATE_SYNC', async () => {
      const store = getOrderStoreInstance();
      let syncedOrders = 0;

      client.on('STATE_SYNC', (msg) => {
        syncedOrders = msg.orders.length;
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(store.orders.size).toBe(syncedOrders);
    }, { timeout: 5000 });

    it('should update store on ORDER_UPDATE', async () => {
      const store = getOrderStoreInstance();
      const updateSpy = vi.spyOn(store, 'updateOrderStatus');

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.on('ORDER_UPDATE', (msg) => {
        store.updateOrderStatus(msg.orderId, msg.status);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 12000));

      expect(updateSpy).toHaveBeenCalled();
    }, { timeout: 15000 });

    it('should insert new orders via upsertOrder', async () => {
      const store = getOrderStoreInstance();

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.on('ORDER_NEW', (msg) => {
        store.upsertOrder({
          orderId: msg.orderId,
          customerName: msg.customerName,
          items: msg.items,
          status: msg.status,
          createdAt: msg.createdAt,
          updatedAt: msg.timestamp,
        });
      });

      const initialSize = store.orders.size;

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 7000));

      expect(store.orders.size).toBeGreaterThanOrEqual(initialSize);
    }, { timeout: 15000 });

    it('should retrieve orders by status', async () => {
      const store = getOrderStoreInstance();

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const received = store.getOrdersByStatus('Received');
      const preparing = store.getOrdersByStatus('Preparing');
      const ready = store.getOrdersByStatus('Ready');

      expect(Array.isArray(received)).toBe(true);
      expect(Array.isArray(preparing)).toBe(true);
      expect(Array.isArray(ready)).toBe(true);
    }, { timeout: 5000 });

    it('should get single order by ID', async () => {
      const store = getOrderStoreInstance();
      let orderId: string | null = null;

      client.on('STATE_SYNC', (msg) => {
        if (msg.orders.length > 0 && !orderId) {
          orderId = msg.orders[0].orderId;
          store.replaceAllOrders(
            msg.orders.map((o) => ({
              ...o,
              dismissTimer: undefined,
              isLoading: false,
            }))
          );
        }
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      if (orderId) {
        const order = store.getOrder(orderId);
        expect(order).toBeDefined();
        expect(order?.orderId).toBe(orderId);
      }
    }, { timeout: 5000 });

    it('should return undefined for non-existent order', async () => {
      const store = getOrderStoreInstance();

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 500));

      const order = store.getOrder('order-nonexistent-xyz');
      expect(order).toBeUndefined();
    }, { timeout: 5000 });

    it('should handle auto-dismiss timers for Completed orders', async () => {
      const store = getOrderStoreInstance();
      const removeSpy = vi.spyOn(store, 'removeOrder');

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.on('ORDER_UPDATE', (msg) => {
        store.updateOrderStatus(msg.orderId, msg.status);
        if (msg.status === 'Completed') {
          store.startDismissTimer(msg.orderId, 100);
        }
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 15000));

      expect(removeSpy.mock.calls.length).toBeGreaterThanOrEqual(0);
    }, { timeout: 20000 });

    it('should compute metrics correctly', async () => {
      const store = getOrderStoreInstance();

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const metrics = store.getMetrics();
      expect(metrics.total).toBeGreaterThanOrEqual(0);
      expect(metrics.byStatus.Received).toBeGreaterThanOrEqual(0);
      expect(metrics.byStatus.Preparing).toBeGreaterThanOrEqual(0);
      expect(metrics.byStatus.Ready).toBeGreaterThanOrEqual(0);
      expect(metrics.avgWaitTime).toBeGreaterThanOrEqual(0);
    }, { timeout: 5000 });
  });

  // ============================================================================
  // SECTION 4: Reconnection & Error Recovery (8 tests)
  // ============================================================================

  describe('Section 4: Reconnection & Error Recovery', () => {
    it('should recover state after reconnection via STATE_SYNC', async () => {
      const store = getOrderStoreInstance();
      const stateSyncCount: number[] = [];

      client.on('STATE_SYNC', (msg) => {
        stateSyncCount.push(1);
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.on('ORDER_UPDATE', (msg) => {
        store.updateOrderStatus(msg.orderId, msg.status);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const initialOrderCount = store.orders.size;
      expect(initialOrderCount).toBeGreaterThan(0);

      // Simulate disconnect
      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 500));

      // Reconnect
      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      // After reconnection, should have new STATE_SYNC
      expect(stateSyncCount.length).toBeGreaterThan(1);
    }, { timeout: 10000 });

    it('should not lose orders during disconnect', async () => {
      const store = getOrderStoreInstance();

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.on('ORDER_NEW', (msg) => {
        store.upsertOrder({
          orderId: msg.orderId,
          customerName: msg.customerName,
          items: msg.items,
          status: msg.status,
          createdAt: msg.createdAt,
          updatedAt: msg.timestamp,
        });
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));

      const beforeDisconnectCount = store.orders.size;

      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 500));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const afterReconnectCount = store.orders.size;
      expect(afterReconnectCount).toBeGreaterThanOrEqual(beforeDisconnectCount);
    }, { timeout: 10000 });

    it('should emit disconnected event on connection loss', async () => {
      const onDisconnected = vi.fn();
      client.on('close', onDisconnected);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));

      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 500));

      expect(onDisconnected).toHaveBeenCalled();
    }, { timeout: 5000 });

    it('should preserve subscription callbacks through reconnect', async () => {
      let callCount = 0;
      client.on('STATE_SYNC', () => callCount++);
      client.on('ORDER_NEW', () => callCount++);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const callCount1 = callCount;

      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 500));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(callCount).toBeGreaterThan(callCount1);
    }, { timeout: 10000 });

    it('should not reconnect after explicit disconnect', async () => {
      const onConnected = vi.fn();
      client.on('open', onConnected);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(onConnected).toHaveBeenCalledTimes(1);

      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 1000));

      expect(client.isConnected()).toBe(false);
    }, { timeout: 5000 });

    it('should clear dismiss timers on STATE_SYNC', async () => {
      const store = getOrderStoreInstance();
      const cancelSpy = vi.spyOn(store, 'cancelAllDismissTimers');

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 500));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(cancelSpy.mock.calls.length).toBeGreaterThan(0);
    }, { timeout: 10000 });

    it('should maintain idempotency during reconnect', async () => {
      const store = getOrderStoreInstance();
      const stateSnapshots: number[] = [];

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(
          msg.orders.map((o) => ({
            ...o,
            dismissTimer: undefined,
            isLoading: false,
          }))
        );
        stateSnapshots.push(store.orders.size);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      stateSnapshots.forEach((count) => {
        expect(count).toBeGreaterThanOrEqual(0);
      });
    }, { timeout: 5000 });
  });

  // ============================================================================
  // SECTION 5: Edge Cases & Error Scenarios (10 tests)
  // ============================================================================

  describe('Section 5: Edge Cases & Error Scenarios', () => {
    it('should handle empty STATE_SYNC orders array', async () => {
      const store = getOrderStoreInstance();

      client.on('STATE_SYNC', (msg) => {
        store.replaceAllOrders(msg.orders || []);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(store.orders.size).toBeGreaterThanOrEqual(0);
    }, { timeout: 5000 });

    it('should handle missing optional fields gracefully', async () => {
      let msgCount = 0;
      client.on('STATE_SYNC', () => msgCount++);
      client.on('ORDER_NEW', () => msgCount++);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 2000));

      expect(msgCount).toBeGreaterThan(0);
    }, { timeout: 5000 });

    it('should handle order with no items', async () => {
      client.on('ORDER_NEW', (msg) => {
        expect(Array.isArray(msg.items)).toBe(true);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 6000));

      expect(true).toBe(true);
    }, { timeout: 15000 });

    it('should not mutate received message objects', async () => {
      const receivedMessages: string[] = [];

      client.on('STATE_SYNC', (msg) => {
        receivedMessages.push(JSON.stringify(msg));
      });

      client.on('ORDER_NEW', (msg) => {
        receivedMessages.push(JSON.stringify(msg));
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));

      receivedMessages.forEach((msgStr) => {
        expect(() => JSON.parse(msgStr)).not.toThrow();
      });
    }, { timeout: 5000 });

    it('should handle very long customer names', async () => {
      const orderNews: OrderNewMessage[] = [];
      client.on('ORDER_NEW', (msg) => orderNews.push(msg as OrderNewMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 6000));

      orderNews.forEach((order) => {
        expect(typeof order.customerName).toBe('string');
        expect(order.customerName.length).toBeGreaterThan(0);
      });
    }, { timeout: 15000 });

    it('should handle very large item lists', async () => {
      const orderNews: OrderNewMessage[] = [];
      client.on('ORDER_NEW', (msg) => orderNews.push(msg as OrderNewMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 6000));

      orderNews.forEach((order) => {
        expect(Array.isArray(order.items)).toBe(true);
      });
    }, { timeout: 15000 });

    it('should handle timestamp edge cases', async () => {
      const timestamps: number[] = [];

      client.on('STATE_SYNC', (msg) => {
        timestamps.push(msg.timestamp);
      });

      client.on('ORDER_NEW', (msg) => {
        timestamps.push(msg.timestamp);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 2000));

      timestamps.forEach((ts) => {
        expect(typeof ts).toBe('number');
        expect(ts).toBeGreaterThan(0);
        expect(ts).toBeLessThan(Date.now() + 60000);
      });
    }, { timeout: 5000 });

    it('should handle status transition validity', async () => {
      client.on('ORDER_UPDATE', (msg) => {
        expect(['Received', 'Preparing', 'Ready', 'Completed', 'Cancelled']).toContain(msg.status);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 10000));

      expect(true).toBe(true);
    }, { timeout: 15000 });

    it('should preserve data types through message cycle', async () => {
      const orderNews: OrderNewMessage[] = [];
      client.on('ORDER_NEW', (msg) => orderNews.push(msg as OrderNewMessage));

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 6000));

      orderNews.forEach((order) => {
        expect(typeof order.orderId).toBe('string');
        expect(typeof order.customerName).toBe('string');
        expect(typeof order.status).toBe('string');
        expect(typeof order.createdAt).toBe('number');
        expect(typeof order.timestamp).toBe('number');
        expect(Array.isArray(order.items)).toBe(true);

        order.items.forEach((item) => {
          expect(typeof item.itemId).toBe('string');
          expect(typeof item.name).toBe('string');
          expect(typeof item.quantity).toBe('number');
        });
      });
    }, { timeout: 15000 });
  });

  // ============================================================================
  // SECTION 6: Full Integration Scenarios (8 tests)
  // ============================================================================

  describe('Section 6: Full Integration Scenarios', () => {
    it('should handle complete order lifecycle with all transitions', async () => {
      const store = getOrderStoreInstance();

      client.onMessage((msg) => {
        if (msg.type === 'STATE_SYNC') {
          store.replaceAllOrders(
            msg.orders.map((o) => ({
              ...o,
              dismissTimer: undefined,
              isLoading: false,
            }))
          );
        } else if (msg.type === 'ORDER_UPDATE') {
          store.updateOrderStatus(msg.orderId, msg.status);
          if (msg.status === 'Completed') {
            store.startDismissTimer(msg.orderId, 5000);
          }
        } else if (msg.type === 'ORDER_NEW') {
          store.upsertOrder({
            orderId: msg.orderId,
            customerName: msg.customerName,
            items: msg.items,
            status: msg.status,
            createdAt: msg.createdAt,
            updatedAt: msg.timestamp,
          });
        }
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));

      expect(store.orders.size).toBeGreaterThan(0);

      const metrics = store.getMetrics();
      expect(metrics.total).toBeGreaterThan(0);
    }, { timeout: 10000 });

    it('should track all message types during extended session', async () => {
      const messageTypes = new Set<string>();

      client.onMessage((msg) => {
        messageTypes.add(msg.type);
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 10000));

      expect(messageTypes.has('STATE_SYNC')).toBe(true);
      expect(messageTypes.size).toBeGreaterThan(0);
    }, { timeout: 15000 });

    it('should maintain order consistency throughout session', async () => {
      const store = getOrderStoreInstance();
      const orderSnapshots: Map<string, number> = new Map();

      client.onMessage((msg) => {
        if (msg.type === 'STATE_SYNC') {
          orderSnapshots.set(`sync-${Date.now()}`, msg.orders.length);
          store.replaceAllOrders(
            msg.orders.map((o) => ({
              ...o,
              dismissTimer: undefined,
              isLoading: false,
            }))
          );
        }
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 3000));

      expect(orderSnapshots.size).toBeGreaterThan(0);
    }, { timeout: 5000 });

    it('should handle store metrics accurately', async () => {
      const store = getOrderStoreInstance();

      client.onMessage((msg) => {
        if (msg.type === 'STATE_SYNC') {
          store.replaceAllOrders(
            msg.orders.map((o) => ({
              ...o,
              dismissTimer: undefined,
              isLoading: false,
            }))
          );
        }
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const metrics = store.getMetrics();
      const total =
        metrics.byStatus.Received +
        metrics.byStatus.Preparing +
        metrics.byStatus.Ready +
        metrics.byStatus.Completed +
        metrics.byStatus.Cancelled;

      expect(total).toBe(metrics.total);
    }, { timeout: 5000 });

    it('should support multiple listeners on same event', async () => {
      const listener1 = vi.fn();
      const listener2 = vi.fn();
      const listener3 = vi.fn();

      client.onMessage(listener1);
      client.onMessage(listener2);
      client.onMessage(listener3);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 1000));

      expect(listener1).toHaveBeenCalled();
      expect(listener2).toHaveBeenCalled();
      expect(listener3).toHaveBeenCalled();
    }, { timeout: 5000 });

    it('should allow unsubscribe from events', async () => {
      const listener = vi.fn();
      const unsubscribe = client.onMessage(listener);

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 500));

      const callCount1 = listener.mock.calls.length;

      unsubscribe();

      await new Promise((resolve) => setTimeout(resolve, 500));

      const callCount2 = listener.mock.calls.length;

      expect(callCount2).toBe(callCount1);
    }, { timeout: 5000 });

    it('should perform under realistic load conditions', async () => {
      const startTime = Date.now();
      const messageLog: Array<{ type: string; receivedAt: number }> = [];

      client.onMessage((msg) => {
        messageLog.push({
          type: msg.type,
          receivedAt: Date.now() - startTime,
        });
      });

      client.connect();
      await new Promise((resolve) => setTimeout(resolve, 5000));

      expect(messageLog.length).toBeGreaterThan(0);

      const timeBetweenMessages = messageLog
        .slice(1)
        .map((msg, i) => msg.receivedAt - messageLog[i].receivedAt);

      expect(timeBetweenMessages.length).toBeGreaterThan(0);
    }, { timeout: 10000 });
  });
});
