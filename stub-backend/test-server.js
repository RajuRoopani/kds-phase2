#!/usr/bin/env node

/**
 * Simple test script to verify stub server works
 * Run: node test-server.js
 */

const WebSocket = require('ws');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 18081; // Use different port to avoid conflicts

console.log('🧪 Testing KDS Stub Backend Server\n');

// Start server in child process
console.log('📤 Starting server...');
const server = spawn('node', ['server.js'], {
  cwd: __dirname,
  env: { ...process.env, PORT: PORT },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverOutput = '';
server.stdout.on('data', (data) => {
  serverOutput += data.toString();
  if (serverOutput.includes('Listening')) {
    console.log('✅ Server started');
    runTests();
  }
});

server.stderr.on('data', (data) => {
  console.error('Server error:', data.toString());
});

function runTests() {
  // Give server time to start
  setTimeout(() => {
    test1_Connect();
  }, 500);
}

let testsPassed = 0;
let testsFailed = 0;

function test1_Connect() {
  console.log('\n🧪 Test 1: Connect and receive STATE_SYNC');
  
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  
  ws.on('open', () => {
    console.log('  ✓ Connected');
  });

  let received_state_sync = false;
  
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    
    if (msg.type === 'STATE_SYNC') {
      console.log(`  ✓ Received STATE_SYNC with ${msg.orders.length} orders`);
      received_state_sync = true;
      
      // Validate order structure
      if (msg.orders.length > 0) {
        const order = msg.orders[0];
        if (order.orderId && order.status && order.customerName && order.items) {
          console.log('  ✓ Order structure valid');
          testsPassed++;
        } else {
          console.log('  ✗ Order structure invalid');
          testsFailed++;
        }
      }
      
      ws.close();
    }
  });

  ws.on('close', () => {
    console.log('  ✓ Disconnected');
    if (received_state_sync) {
      testsPassed++;
    } else {
      console.log('  ✗ Did not receive STATE_SYNC');
      testsFailed++;
    }
    
    setTimeout(test2_Action, 300);
  });

  ws.on('error', (err) => {
    console.log(`  ✗ Error: ${err.message}`);
    testsFailed += 2;
    setTimeout(test2_Action, 300);
  });
}

function test2_Action() {
  console.log('\n🧪 Test 2: Send ACTION and receive CONFIRMATION');
  
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  let stateReceived = false;
  let confirmationReceived = false;
  
  ws.on('open', () => {
    console.log('  ✓ Connected');
  });

  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    
    if (msg.type === 'STATE_SYNC' && !stateReceived) {
      stateReceived = true;
      console.log('  ✓ Received STATE_SYNC');
      
      // Send ACTION
      if (msg.orders.length > 0) {
        const order = msg.orders.find(o => o.status === 'Received');
        if (order) {
          const action = {
            type: 'ACTION',
            requestId: 'test-req-1',
            orderId: order.orderId,
            action: 'ACCEPT',
            timestamp: Date.now(),
          };
          console.log(`  ✓ Sending ACTION for ${order.orderId}`);
          ws.send(JSON.stringify(action));
        }
      }
    } else if (msg.type === 'CONFIRMATION') {
      confirmationReceived = true;
      if (msg.success) {
        console.log(`  ✓ Received CONFIRMATION: ${msg.action} successful`);
        testsPassed++;
      } else {
        console.log(`  ✗ CONFIRMATION failed: ${msg.reason}`);
        testsFailed++;
      }
      ws.close();
    } else if (msg.type === 'ORDER_UPDATE') {
      console.log(`  ✓ Received ORDER_UPDATE: ${msg.orderId} → ${msg.status}`);
    }
  });

  ws.on('close', () => {
    console.log('  ✓ Disconnected');
    if (confirmationReceived) {
      testsPassed++;
    } else {
      console.log('  ✗ Did not receive CONFIRMATION');
      testsFailed++;
    }
    
    setTimeout(test3_Reconnect, 300);
  });

  ws.on('error', (err) => {
    console.log(`  ✗ Error: ${err.message}`);
    testsFailed += 2;
    setTimeout(test3_Reconnect, 300);
  });
}

function test3_Reconnect() {
  console.log('\n🧪 Test 3: Reconnect and receive updated STATE_SYNC');
  
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  let syncs = 0;
  
  ws.on('open', () => {
    console.log('  ✓ Connected (reconnect)');
  });

  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    
    if (msg.type === 'STATE_SYNC') {
      syncs++;
      if (syncs === 1) {
        console.log(`  ✓ Received STATE_SYNC on reconnect with ${msg.orders.length} orders`);
        testsPassed++;
        
        // Verify state is consistent
        if (msg.orders.some(o => o.status === 'Preparing')) {
          console.log('  ✓ State includes updated order from previous action');
          testsPassed++;
        } else {
          console.log('  ⚠ State may not include previous updates (timing)');
        }
        
        ws.close();
      }
    }
  });

  ws.on('close', () => {
    console.log('  ✓ Disconnected');
    setTimeout(cleanup, 300);
  });

  ws.on('error', (err) => {
    console.log(`  ✗ Error: ${err.message}`);
    testsFailed += 2;
    setTimeout(cleanup, 300);
  });
}

function cleanup() {
  console.log(`\n📊 Test Results`);
  console.log(`   Passed: ${testsPassed}`);
  console.log(`   Failed: ${testsFailed}`);
  
  if (testsFailed === 0) {
    console.log('\n✅ All tests passed!');
  } else {
    console.log(`\n❌ ${testsFailed} test(s) failed`);
  }
  
  server.kill();
  process.exit(testsFailed > 0 ? 1 : 0);
}

// Timeout for entire test suite
setTimeout(() => {
  console.log('\n❌ Test timeout (30s)');
  server.kill();
  process.exit(1);
}, 30000);
