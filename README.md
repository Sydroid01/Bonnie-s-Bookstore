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
You will see these collections: `books`, `users`, `sessions`, `carts`, `wishlists`, `messages`, `orders`, `pages`.
Books you add on the Admin page, orders, contact messages and new accounts appear there (use Compass's refresh button).
`npm run seed` prints how many documents each collection has; `npm run seed -- --reset` re-inserts the starter books.

## Configuration (environment variables)
| Variable | Default |
|---|---|
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` |
| `DB_NAME` | `bonnies_bookstore` |
| `PORT` | `3000` |
| `SITE_URL` | `http://localhost:3000` (used in password-reset links - set to your real address) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | not set: reset links are printed in the server console instead of emailed |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@bonnies.local` / `bonnie123` (change before deploying) |

## Pages
- `/` one-scroll page: **Home**, **Bookshop** and **Books** sections. The header tabs jump to each section (and highlight the one in view); the old `/bookshop.html` and `/books.html` URLs redirect here.
- `/about.html` About + contact form, `/admin.html` Admin dashboard (admin login only)

## CRUD (API)
| Resource | Create | Read | Update | Delete |
|---|---|---|---|---|
| Books | POST /api/books (admin) | GET /api/books, /api/books/:id | PUT /api/books/:id (admin) | DELETE /api/books/:id (admin) |
| Cart | POST /api/cart | GET /api/cart | PATCH /api/cart/:id {qty} | DELETE /api/cart/:id |
| Wishlist | POST /api/wishlist (toggle) | GET /api/wishlist | - | POST again (toggle off) |
| Account | POST /api/register | POST /api/login, GET /api/me | PUT /api/me (name, password) | DELETE /api/me {password} |
| Messages | POST /api/contact | GET /api/messages (admin) | PATCH /api/messages/:id {read} (admin) | DELETE /api/messages/:id (admin) |
| Orders | POST /api/checkout | GET /api/orders (`?all=1` for admin) | PATCH /api/orders/:id {status} (admin) | DELETE /api/orders/:id (customer cancels, admin removes) |

**Accounts:** visitors can browse freely, but adding to the cart or wishlist (and checkout) needs an account. The site shows an "Account required" popup with a Login / Register button, and the server enforces it with a 401.

**After login:** a welcome popup appears. Admins are then taken to the admin dashboard (`/admin.html`, with an overview of stock, messages and orders plus the management tabs); customers go straight to the home page. Customers manage their profile and orders from the **Account** button in the header.

**Stock:** every book has a `stock` count (editable in Admin). Adding to the cart is limited to the copies in stock, checkout takes the copies off the shelf (and refuses if someone else bought them first), and cancelling an order puts them back. `POST /api/cart` accepts `{ id, qty }`. Books created before stock existed are given 10 copies on startup.

Guests are tracked by an anonymous client id; logged-in users by token.
`data/books.json` is only the starter catalogue used for seeding. **Forgot password:** the login form has a "Forgot password?" link (customers and the admin use the same flow). The server stores only a hash of a single-use reset token (valid 30 minutes, newest link wins), emails `SITE_URL/reset-password.html?token=...`, never reveals whether an email has an account, rate-limits requests, and logs the account out everywhere after a reset. Without SMTP settings the link is printed in the server console. Set `ADMIN_EMAIL` to a real inbox so the admin can receive reset emails.

**Wrong-password limit:** 5 wrong passwords in 15 minutes lock that email for 15 minutes (the login form shows the attempts left, then a countdown). It applies to unknown emails too, so it never reveals which accounts exist, and it also covers the current-password checks when changing a password or deleting an account. Counters live in the `attempts` collection. A successful login or a password reset clears them.

**Settings file:** copy `.env.example` to `.env` to set the options above without typing environment variables (works on Windows too).

**Show the reset page on the website (test mode):** with no email set up, put `SHOW_RESET_LINK=true` in `.env`. After someone enters an email in "Forgot password?", the page shows an "Open the reset page" button right away. It only works for requests coming from the same computer (localhost), but it lets anyone who can reach the form take over any account, so never enable it on a public website; use real email (SMTP settings) there.

**Guests** can browse everything. The log in / register prompt only appears when they use Add to cart, Add to wishlist or Account.

**Messages:** contact-form messages from the About page appear in the dashboard's Messages tab (read / unread / delete) and are stored in the `messages` collection.

**Editable About page:** the admin dashboard's *About page* tab edits the About page's heading, subheading, text and photo (stored in the `pages` collection; `GET/PUT /api/about`).

**Account menu:** customers find Profile, Orders and Wishlist under *Account* in the header; the Cart stays beside it.

Passwords are salted+scrypt hashed; logins are stored in the `sessions` collection and expire after 7 days. Images go in `public/images/` (see the README.txt there).
