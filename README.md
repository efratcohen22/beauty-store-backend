# Beauty Store: backend

A REST API for an online store: products, cart, orders, accounts, and contact messages. It serves [beauty-store-frontend](https://github.com/efratcohen22/beauty-store-frontend).

## Features

- **Accounts:** registration and login with bcrypt-hashed passwords and JWTs, plus customer and admin roles.
- **Products:** filtering, search, and categories, with admin-only create, update, delete, and stock changes.
- **Cart:** works for signed-in users and for guests (through a session ID), and can merge a guest cart after login.
- **Orders:** checks stock, records prices at purchase time, and restores stock on cancellation. Customers can only see their own orders.
- **Uploads:** admin-only product images, stored in Cloudinary.
- **Safeguards:** Joi validation on the main write routes, Helmet headers, an allowed CORS origin, and 100 requests per 15 minutes per IP address.

No payment provider is connected. An order stores the chosen payment method only.

## Architecture

```mermaid
flowchart LR
    Client --> MW["Helmet, rate limit, CORS"]
    MW --> Routes["Express routes"]
    Routes --> Guard["JWT and role checks,<br/>Joi validation"]
    Guard --> Models["Mongoose models"]
    Models --> DB[("MongoDB")]
    Guard --> Cloud["Cloudinary<br/>(images)"]
```

```
app.js         middleware and route mounting
server.js      database connection and startup
routes/        products, auth, cart, orders, contact, upload
middleware/    authentication, validation, error handling
models/        User, Product, Cart, Order, ContactMessage
scripts/       development seed data
test/          API tests
```

## Stack

Node.js, Express 4, MongoDB with Mongoose 9, JSON Web Tokens, bcrypt, Joi, Multer, and Cloudinary.

## Run locally

Requires Node.js 20 or later and MongoDB.

```bash
npm ci
cp .env.example .env    # set JWT_SECRET to a long random value
npm run seed            # sample products and two development accounts
npm run dev             # http://localhost:5000/api/health
```

> `npm run seed` deletes every product and user in the configured database first. Its sample accounts use passwords that are public in this repository, so never run it against a shared or production database.

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | No | Defaults to `mongodb://localhost:27017/beauty-store` |
| `JWT_SECRET` | Yes | Signs access tokens |
| `JWT_EXPIRES_IN` | No | Defaults to `7d` |
| `FRONTEND_URL` | Yes, for the frontend | Allowed CORS origin, `http://localhost:5173` with Vite |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | For uploads | Image storage |
| `PORT` | No | Defaults to `5000` |

## API

Send the token as `Authorization: Bearer <token>`. Guests pass their cart session in `x-session-id`.

| Resource | Public | Signed in | Admin |
|---|---|---|---|
| `/api/auth` | `POST /register`, `POST /login` | `GET`, `PUT /profile`, `PUT /change-password` | |
| `/api/products` | `GET /`, `/featured`, `/categories`, `/:id` | | `POST /`, `PUT`, `DELETE /:id`, `POST /:id/stock` |
| `/api/cart` | `GET /`, `/count`, `POST /add`, `PUT /update`, `DELETE /remove/:productId`, `/clear` | `POST /merge` | |
| `/api/orders` | | `POST /`, `GET /`, `GET /:id`, `POST /:id/cancel` | `PUT /:id/status`, `GET /stats/summary`, `GET /user/:userId` |
| `/api/contact` | `POST /` | | `GET /`, `GET /:id`, `PUT /:id/status` |
| `/api/upload` | | | `POST /image`, `POST /multiple`, `GET /images`, `DELETE /image/:publicId` |

```bash
curl "http://localhost:5000/api/products/featured"
```

## Tests

```bash
npm test
```

The API tests cover accounts, roles, orders and stock, guest carts, and query handling. They need a running MongoDB and use a separate `beauty-store-test` database, which they clear. Set `TEST_MONGODB_URI` to use another one. GitHub Actions runs them on every pull request.

## Limitations and next steps

- Stock is checked and then updated in separate steps, so two simultaneous orders could oversell the last item. An atomic update or a transaction would fix this.
- Order numbers are derived from the last order of the day, which has the same race.
- Password reset is a stub: the endpoint responds, but no email is sent.
- The email pattern in the models is slow on some long addresses and rejects valid endings such as `.info`.
- Image uploads to Cloudinary are not covered by the tests.

## License

Declared as MIT in `package.json`.
