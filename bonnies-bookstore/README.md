# Bonnie's Bookstore

Frontend (plain HTML/CSS/JS) + Node.js backend + **MongoDB**.

## Run
1. Install MongoDB Community Server (or create a free MongoDB Atlas cluster) and make sure it is running.
2. In this folder:

       npm install
       npm start          # then open http://localhost:3000

Needs Node 18+. On first start the app creates the database, all collections and indexes, and seeds the 9 starter books.

## See it in MongoDB Compass
Open Compass, connect to `mongodb://127.0.0.1:27017` (or your Atlas string), then open the **bonnies_bookstore** database.
You will see these collections: `books`, `users`, `sessions`, `carts`, `wishlists`, `messages`, `orders`.
Books you add on the Admin page, orders, contact messages and new accounts appear there (use Compass's refresh button).
`npm run seed` prints how many documents each collection has; `npm run seed -- --reset` re-inserts the starter books.

## Configuration (environment variables)
| Variable | Default |
|---|---|
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` |
| `DB_NAME` | `bonnies_bookstore` |
| `PORT` | `3000` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@bonnies.local` / `bonnie123` (change before deploying) |

## Pages
- `/` Home, `/bookshop.html` Bookshop, `/books.html` product page (`?id=1984`), `/about.html` About + contact form, `/admin.html` Admin (admin login only)

## CRUD (API)
| Resource | Create | Read | Update | Delete |
|---|---|---|---|---|
| Books | POST /api/books (admin) | GET /api/books, /api/books/:id | PUT /api/books/:id (admin) | DELETE /api/books/:id (admin) |
| Cart | POST /api/cart | GET /api/cart | PATCH /api/cart/:id {qty} | DELETE /api/cart/:id |
| Wishlist | POST /api/wishlist (toggle) | GET /api/wishlist | - | POST again (toggle off) |
| Account | POST /api/register | POST /api/login, GET /api/me | PUT /api/me (name, password) | DELETE /api/me {password} |
| Messages | POST /api/contact | GET /api/messages (admin) | PATCH /api/messages/:id {read} (admin) | DELETE /api/messages/:id (admin) |
| Orders | POST /api/checkout | GET /api/orders (`?all=1` for admin) | PATCH /api/orders/:id {status} (admin) | DELETE /api/orders/:id (customer cancels, admin removes) |

Guests are tracked by an anonymous client id; logged-in users by token.
`data/books.json` is only the starter catalogue used for seeding. Passwords are salted+scrypt hashed; logins are stored in the `sessions` collection and expire after 7 days. Images go in `public/images/` (see the README.txt there).
