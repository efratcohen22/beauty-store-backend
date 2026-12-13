const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');

process.env.JWT_SECRET = 'test-only-secret';

const app = require('../app');
const User = require('../models/User');
const Product = require('../models/Product');
const { generateToken } = require('../middleware/auth');

// The suite deletes data, so it refuses to run on a database that is not named for tests.
const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/beauty-store-test';

const account = {
  firstName: 'Dana',
  lastName: 'Levi',
  email: 'dana@example.com',
  password: 'sample-pass-1',
  phone: '0501234567'
};

const shippingAddress = {
  firstName: 'Dana',
  lastName: 'Levi',
  street: 'Example 1',
  city: 'Tel Aviv',
  zipCode: '1234567',
  phone: '0501234567'
};

const bearer = (user) => `Bearer ${generateToken(user._id)}`;

const createUser = (overrides = {}) => User.create({ ...account, ...overrides });

const createProduct = (overrides = {}) => Product.create({
  name: 'Table lamp',
  description: 'A lamp used only in tests',
  price: 100,
  category: 'תאורה',
  imageUrl: 'https://example.com/lamp.jpg',
  imagePublicId: 'test/lamp',
  stockQuantity: 5,
  ...overrides
});

const placeOrder = (user, product, quantity) => request(app)
  .post('/api/orders')
  .set('Authorization', bearer(user))
  .send({
    items: [{ productId: String(product._id), quantity }],
    shippingAddress,
    paymentMethod: 'credit_card'
  });

before(async () => {
  await mongoose.connect(uri);
  assert.match(mongoose.connection.name, /test$/, 'Use a database whose name ends in "test"');
});

beforeEach(async () => {
  for (const model of Object.values(mongoose.models)) {
    await model.deleteMany({});
  }
});

after(async () => {
  await mongoose.disconnect();
});

test('registration stores a hashed password and never returns it', async () => {
  const res = await request(app).post('/api/auth/register').send(account);

  assert.equal(res.status, 201);
  assert.ok(!JSON.stringify(res.body).includes(account.password));
  const stored = await User.findOne({ email: account.email }).select('+password');
  assert.notEqual(stored.password, account.password);
  assert.ok(await stored.comparePassword(account.password));
});

test('login rejects a wrong password', async () => {
  await createUser();

  const good = await request(app).post('/api/auth/login')
    .send({ email: account.email, password: account.password });
  const bad = await request(app).post('/api/auth/login')
    .send({ email: account.email, password: 'wrong-pass-1' });

  assert.equal(good.status, 200);
  assert.equal(bad.status, 401);
});

test('creating a product requires an admin', async () => {
  const customer = await createUser();

  const anonymous = await request(app).post('/api/products').send({});
  const asCustomer = await request(app).post('/api/products')
    .set('Authorization', bearer(customer)).send({});

  assert.equal(anonymous.status, 401);
  assert.equal(asCustomer.status, 403);
});

test('an order uses the stored price and reduces stock', async () => {
  const user = await createUser();
  const product = await createProduct({ price: 100, stockQuantity: 5 });

  const res = await placeOrder(user, product, 2);

  assert.equal(res.status, 201);
  assert.equal(res.body.data.totalAmount, 200);
  assert.match(res.body.data.orderNumber, /^ORD\d{9}$/);
  assert.equal((await Product.findById(product._id)).stockQuantity, 3);
});

test('an order larger than the stock is rejected and changes nothing', async () => {
  const user = await createUser();
  const product = await createProduct({ stockQuantity: 1 });

  const res = await placeOrder(user, product, 2);

  assert.equal(res.status, 400);
  assert.equal((await Product.findById(product._id)).stockQuantity, 1);
});

test('cancelling an order restores the stock', async () => {
  const user = await createUser();
  const product = await createProduct({ stockQuantity: 5 });
  const order = await placeOrder(user, product, 2);

  const res = await request(app)
    .post(`/api/orders/${order.body.data._id}/cancel`)
    .set('Authorization', bearer(user));

  assert.equal(res.status, 200);
  assert.equal((await Product.findById(product._id)).stockQuantity, 5);
});

test("a customer cannot read another customer's order", async () => {
  const owner = await createUser();
  const other = await createUser({ email: 'noa@example.com' });
  const order = await placeOrder(owner, await createProduct(), 1);

  const res = await request(app)
    .get(`/api/orders/${order.body.data._id}`)
    .set('Authorization', bearer(other));

  assert.equal(res.status, 403);
});

test('a guest cart is found again through its session ID', async () => {
  const product = await createProduct();

  const added = await request(app).post('/api/cart/add')
    .send({ productId: String(product._id), quantity: 2 });
  const { sessionId } = added.body.data;
  const cart = await request(app).get('/api/cart').set('x-session-id', sessionId);

  assert.match(sessionId, /^session_[0-9a-f-]{36}$/);
  assert.equal(cart.body.data.totalItems, 2);
});

test('query parameters cannot inject MongoDB operators', async () => {
  await createProduct();

  // As an operator this would exclude the only product. As plain text it is ignored.
  const res = await request(app).get('/api/products')
    .query('category[$ne]=' + encodeURIComponent('תאורה'));

  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 1);
});

test('the image upload rejects files that are not images', async () => {
  const admin = await createUser({ role: 'admin' });

  const res = await request(app).post('/api/upload/image')
    .set('Authorization', bearer(admin))
    .attach('image', Buffer.from('not an image'), 'note.txt');

  assert.notEqual(res.status, 200);
  assert.equal(res.body.success, false);
});
