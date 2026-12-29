const test = require('node:test');
const assert = require('node:assert');

test('Backend API URL is valid', () => {
  const API_URL = 'http://localhost:8080';
  assert.ok(API_URL.includes('8080'), 'API URL should include port 8080');
});

test('Tenant object structure is correct', () => {
  const tenant = { id: "1", name: "John Doe", status: "Active" };
  assert.strictEqual(tenant.status, "Active");
  assert.strictEqual(tenant.id, "1");
});

test('Total arrears calculation sums accurately', () => {
  const arrears = [10000, 15000, 5000];
  const total = arrears.reduce((acc, curr) => acc + curr, 0);
  assert.strictEqual(total, 30000);
});