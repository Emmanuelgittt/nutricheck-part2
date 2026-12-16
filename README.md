# NutriCheck – WEB700 Final Project (Parts 1–4)

**Team NutriCheck:** Emmanuel Okonkwo (121127252), Obioma Fortune (111118261)
**Course:** WEB700 – Web Programming, Seneca Polytechnic
**Trello:** https://trello.com/b/JjHscnz0/nutricheck-part-2
**Live site (Vercel):** https://nutricheck-final.vercel.app · **API docs:** https://nutricheck-final.vercel.app/docs

NutriCheck helps students and families compare grocery products by their **Nutri-Score (A to E)**, calories and sugar.

- **Part 1:** front-end site (HTML, CSS, JavaScript)
- **Part 2:** Express backend that read a local JSON file, with EJS pages and a search form
- **Part 3:** the data now lives in **Neon PostgreSQL**. Every route reads and writes the database through **Sequelize**, and users can **create, read, update and delete** products, with server-side validation.
- **New: Suggestion box.** Visitors can suggest products they want added, with nutrition values. Each suggestion is reviewed: **approving** it automatically adds it to the products table.
- **Phase 2:** an EJS page at **`/docs`** documenting every route (with example responses) and the Postman collection to download and run; **API key security** for the API routes that change data.
- **Final phase:** **deployed on Vercel** (section 9), Postman environments for local and live testing, **sorting** (Nutri-Score, calories, sugar, name), and a **duplicate barcode check**.
- **Part 4 (security):** a `users` table with **bcrypt** password hashes, **login / logout / register**, **sessions stored in Neon**, **admin and viewer roles** with `requireLogin` / `requireAdmin` middleware, and **Helmet** security headers (section 4.4).

---

## 1. How to run

```
npm install
```

Create a file called `.env` in the project folder (copy `.env.example`) and paste your Neon connection string:

```
DATABASE_URL=postgresql://USER:PASSWORD@HOST.neon.tech/neondb?sslmode=require
API_KEY=a-long-random-value
SESSION_SECRET=another-long-random-value
```

`SESSION_SECRET` signs the login cookie (a development value is used locally if it is missing).

`API_KEY` protects the API routes that change data (see 4.3). If it is left out, the server uses the development key `nutricheck-dev-key` and prints a note. `.env` is listed in `.gitignore`, so the password is never uploaded to GitHub.

Load the data into Neon (only needed once, or to reset the table):

```
node scripts/import-to-neon.js
```

Create an administrator account (the password is hashed with bcrypt; it is never stored):

```
node scripts/create-user.js admin "<a strong password>" admin "NutriCheck Admin"
```

Anyone can create a **viewer** account at `/register`.

Start the server:

```
node server.js
```

Open **http://localhost:8080**. The terminal shows `Connected to Neon PostgreSQL.` when the database connection works.

---

## 2. Project structure

```
nutricheck/
├── server.js                  ← Express app: all page and API routes, validation
├── config/database.js         ← Sequelize connection to Neon (reads DATABASE_URL from .env)
├── models/Product.js          ← Sequelize model for the "products" table
├── models/Suggestion.js       ← Sequelize model for the "suggestions" table
├── models/User.js             ← Part 4: the "users" table (bcrypt password hashes, role)
├── middleware/auth.js         ← Part 4: requireLogin and requireAdmin
├── scripts/create-user.js     ← Part 4: create an admin or viewer from the terminal
├── docs/api-routes.js         ← Phase 2: the route list shown on the /docs page
├── scripts/
│   ├── prepare-data.js        ← Part 2: cleans the raw Open Food Facts export
│   └── import-to-neon.js      ← Part 3: copies data/products.json into Neon
├── data/products.json         ← cleaned dataset (only used by the import script now)
├── source-data/               ← raw Part 1 export
├── views/                     ← EJS templates
│   ├── header.ejs, footer.ejs, card.ejs
│   ├── index.ejs, products.ejs, product.ejs, product-form.ejs
│   ├── suggestions.ejs, suggestion-form.ejs
│   ├── search.ejs, 404.ejs, error.ejs
│   ├── docs.ejs               ← Phase 2: routes and API documentation page
│   ├── login.ejs, register.ejs, dashboard.ejs, 403.ejs  ← Part 4
├── public/                    ← style.css, placeholder.svg
├── postman/
│   ├── NutriCheck.postman_collection.json         ← 48 requests with tests
│   ├── NutriCheck-local.postman_environment.json  ← localhost + dev key
│   └── NutriCheck-production.postman_environment.json ← live Vercel URL
├── vercel.json                ← Vercel deployment settings
├── .env.example               ← template for DATABASE_URL, API_KEY and PORT
└── package.json
```

---

## 3. Database structure

**Database:** Neon PostgreSQL (`neondb`), **table:** `products`, **rows:** 195 imported from our Part 2 JSON file.

| Column | Type | Rules / notes |
|---|---|---|
| `id` | VARCHAR(20) | **Primary key**, e.g. `nc-001`. New products get the next number automatically. |
| `barcode` | VARCHAR(20) | from Open Food Facts |
| `name` | VARCHAR(200) | **required** |
| `brand` | VARCHAR(200) | optional |
| `quantity` | VARCHAR(50) | e.g. "500 g" |
| `foodGroup` | VARCHAR(100) | used for filtering |
| `nutriScore` | VARCHAR(1) | only `a`–`e` |
| `novaGroup` | INTEGER | 1–4 |
| `image`, `imageSmall` | TEXT | photo links |
| `calories` | FLOAT | kcal per 100 g, 0–1000 |
| `fat`, `saturatedFat`, `carbohydrates`, `sugars`, `fiber`, `proteins`, `salt` | FLOAT | grams per 100 g, 0–100 |
| `ingredients` | JSONB | list of ingredients |
| `createdAt`, `updatedAt` | TIMESTAMP | added by Sequelize |

**Table: `suggestions`** (created automatically when the server starts)

| Column | Type | Rules / notes |
|---|---|---|
| `id` | INTEGER | **Primary key**, auto-increment |
| `name` | VARCHAR(200) | **required** |
| `brand`, `quantity`, `foodGroup`, `nutriScore`, `novaGroup`, `image` | same as products | same validation as products |
| `calories` … `salt` | FLOAT | same nutrition rules as products |
| `ingredients` | JSONB | list |
| `note` | VARCHAR(500) | why they want it added (optional) |
| `submittedBy` | VARCHAR(100) | name of the person (optional) |
| `status` | VARCHAR(10) | `pending` (default), `approved` or `rejected` |
| `productId` | VARCHAR(20) | id of the product created when approved |
| `createdAt`, `updatedAt` | TIMESTAMP | added by Sequelize |

**Table: `users`** (Part 4, created automatically)

| Column | Type | Rules / notes |
|---|---|---|
| `id` | INTEGER | **Primary key**, auto-increment |
| `name` | VARCHAR(100) | **required** |
| `username` | VARCHAR(50) | **required, unique**, 3–50 characters (letters, numbers, `_ . -`), stored lower-case |
| `passwordHash` | VARCHAR(100) | **required** – bcrypt hash (cost 12), never the password itself |
| `role` | VARCHAR(10) | `admin` or `viewer` (default `viewer`) |
| `createdAt`, `updatedAt` | TIMESTAMP | added by Sequelize |

**Table: `sessions`** (Part 4, created by `connect-session-sequelize`): `sid` (primary key), `expires`, `data`. Each login is a row; it expires after 2 hours and is deleted on logout.

**How the two tables connect:** approving a suggestion runs **one database transaction** that creates the row in `products` and sets the suggestion's `status` to `approved` and its `productId` to the new product's id. Either both changes are saved or neither is.

**Nested data decision:** in the JSON file, nutrition values were inside a nested `nutrition` object. We **flattened** them into separate number columns so they can be filtered and sorted with SQL. The `ingredients` array is kept as **JSONB** because we only display it.

---

## 4. Routes

### 4.1 Pages (EJS)

| Method | Route | What it does | Database query |
|---|---|---|---|
| GET | `/` | Home page with the product count | `Product.count()` |
| GET | `/products` | All products as cards. Filters: `?group=`, `?grade=`; sort: `?sort=name\|grade\|calories\|sugars` | `Product.findAll({ where, order })` |
| GET | `/products/add` | Form to add a product | – |
| POST | `/products/add` | Validates the form, checks the barcode is not already used (409), then saves | `Product.findOne({ where: { barcode } })`, `Product.create()` → redirect |
| GET | `/products/:id` | Product details with Edit and Delete buttons | `Product.findByPk(id)` (404 page if not found) |
| GET | `/products/:id/edit` | Edit form filled with current values | `Product.findByPk(id)` |
| POST | `/products/:id/edit` | Validates, then saves changes | `product.update()` → redirect |
| POST | `/products/:id/delete` | Deletes after a confirmation | `product.destroy()` → redirect to `/products` |
| GET | `/search` | Search form | – |
| POST | `/search` | Searches name and brand | `Product.findAll` with `ILIKE` |
| GET | `/suggestions/new` | Suggestion form | – |
| POST | `/suggestions` | Validates, then saves with status "pending" | `Suggestion.create()` → redirect |
| GET | `/suggestions` | Suggestion box list. Filter: `?status=pending` | `Suggestion.findAll({ where, order })` |
| POST | `/suggestions/:id/approve` | Creates the product and marks it approved | transaction: `Product.create()` + `suggestion.update()` |
| POST | `/suggestions/:id/reject` | Marks it rejected | `suggestion.update({ status })` |
| POST | `/suggestions/:id/delete` | Deletes the suggestion | `suggestion.destroy()` |

HTML forms can only send GET or POST, so the page routes use **POST** for edit and delete. The API below uses the proper **PUT** and **DELETE** methods.

### 4.2 JSON API

Base URL: `http://localhost:8080` locally, or https://nutricheck-final.vercel.app live · Full documentation page: **`/docs`**

Routes marked 🔑 need the `x-api-key` header (401 if missing, 403 if wrong).

| Method | Route | Success | Errors |
|---|---|---|---|
| GET | `/api/products` | 200 `{ count, products }` | 400 if `grade` is not a–e |
| GET | `/api/products?grade=a&group=Beverages&sort=calories` | 200, filtered and sorted list | 400 if `sort` is not name, grade, calories or sugars |
| GET | `/api/products/:id` | 200, one product | 404 `{ error }` |
| GET | `/api/search?keyword=quaker` | 200 `{ keyword, count, results }` | 400 if keyword is missing |
| POST | 🔑 `/api/products` | 201 `{ message, product }` | 400 `{ error, details[] }`, 409 duplicate barcode |
| PUT | 🔑 `/api/products/:id` | 200 `{ message, product }` | 400 validation, 404 not found, 409 duplicate barcode |
| DELETE | 🔑 `/api/products/:id` | 200 `{ message, id }` | 404 not found |
| GET | `/api/suggestions?status=pending` | 200 `{ count, suggestions }` | 400 if status is not valid |
| GET | `/api/suggestions/:id` | 200, one suggestion | 404 |
| POST | `/api/suggestions` | 201 `{ message, suggestion }` (status "pending") | 400 validation |
| PATCH | 🔑 `/api/suggestions/:id` with `{ "status": "approved" }` or `"rejected"` | 200 (approved also returns the new `product`) | 400 bad status, 404 not found, 409 already reviewed |
| DELETE | 🔑 `/api/suggestions/:id` | 200 | 404 |
| any | unknown `/api/...` route | | 404 `{ error }` |

### 4.3 Security: API key

Reading data and sending a suggestion are public. Creating, updating and deleting products, and approving, rejecting or deleting suggestions through the API, need the header `x-api-key`. The `requireApiKey` middleware in `server.js` checks it before the route runs:

- no header → **401** `{ "error": "API key required. Send it in the x-api-key header." }`
- wrong key → **403** `{ "error": "API key is not valid." }`

The key lives in `.env` (`API_KEY`) locally and in the host's environment settings when deployed, never in GitHub. In Postman it is the collection variable `apiKey`, sent on every request by the collection's **Authorization** tab (type API Key).

**Create example:** `POST /api/products` (with header `x-api-key: nutricheck-dev-key`)

```json
{
  "name": "Postman Test Granola",
  "brand": "Team NutriCheck",
  "quantity": "400 g",
  "foodGroup": "Cereals and potatoes",
  "nutriScore": "b",
  "novaGroup": 3,
  "calories": 420,
  "sugars": 9.5,
  "ingredients": ["oats", "honey", "almonds"]
}
```

Response `201 Created`:

```json
{ "message": "Product created", "product": { "id": "nc-196", "name": "Postman Test Granola", "nutriScore": "b", "...": "..." } }
```

**Update example:** `PUT /api/products/nc-196` with only the fields to change:

```json
{ "sugars": 6, "nutriScore": "a" }
```

**Validation error example** (`400 Bad Request`):

```json
{
  "error": "Validation failed",
  "details": [
    "Product name is required.",
    "Nutri-Score must be A, B, C, D or E.",
    "NOVA group must be a whole number from 1 to 4.",
    "Calories must be a number that is 0 or more."
  ]
}
```

---

### 4.4 Part 4: accounts, roles and Helmet

| Who | Can do |
|---|---|
| **Public visitor** | browse, view details, search, filter, sort, suggest a product, read `/docs`, log in or register |
| **Viewer** (signed in) | everything above, plus the **dashboard** and the **suggestion box list** (read-only) |
| **Administrator** | everything above, plus **add, edit and delete products** and **approve, reject or delete suggestions** |

How it works (`server.js`, `middleware/auth.js`, `models/User.js`):

1. **Register** (`/register`) creates a **viewer**: the password is checked (8+ characters, typed twice) and hashed with `bcrypt.hash(password, 12)`. Administrators are created with `scripts/create-user.js`.
2. **Login** (`POST /login`) finds the user and runs `bcrypt.compare`. Wrong username **or** wrong password gives the same message, **"Invalid username or password."** (401), so attackers cannot tell which usernames exist. On success the session is **regenerated** (new id) and `{ id, name, username, role }` is stored in it.
3. **Sessions** are saved in the **`sessions` table in Neon** (`connect-session-sequelize`), so logins survive restarts and work on Vercel. The cookie `nutricheck.sid` is **HttpOnly**, **SameSite=Lax**, **Secure** on Vercel (HTTPS only), and expires after **2 hours**.
4. **`requireLogin`** sends visitors without a session to `/login` (302). **`requireAdmin`** also checks `role === "admin"`; a viewer gets the **403** page.
5. **Logout** (`POST /logout`) destroys the session row and clears the cookie.
6. **Helmet** adds security headers to every response: Content-Security-Policy (only our own scripts; no inline JavaScript), X-Content-Type-Options `nosniff`, X-Frame-Options `SAMEORIGIN`, Strict-Transport-Security, Referrer-Policy, and it removes `X-Powered-By`. Because the CSP blocks inline JavaScript, the delete confirmations moved to `public/app.js`.
7. The **API** keeps the API-key check (section 4.3) for scripts and Postman.

---

## 5. Server-side validation

The same `validateProduct()` function checks data from both the HTML forms and the API, before anything is saved:

- **name** is required, max 200 characters
- **barcode** must be 8–14 digits, and **unique**: a barcode already used by another product gives **409** with the name of that product
- **brand** max 200, **quantity** max 50, **foodGroup** max 100 characters
- **nutriScore** must be A–E (any case) or empty
- **novaGroup** must be a whole number from 1 to 4
- **calories** must be a number from 0 to 1000; other nutrition values from 0 to 100 g
- **image** must start with `http://` or `https://`
- **ingredients** can be a JSON array or comma-separated text
- suggestions also check **note** (max 500) and **submittedBy** (max 100); a suggestion can only be approved or rejected **once** (409 otherwise)

Other error handling:
- unknown ids return **404**
- a broken JSON body returns **400** "Request body is not valid JSON."
- unknown pages show the **404 page**, and unknown `/api` routes return **404 JSON**
- database errors are caught and return a **500** message instead of crashing
- every request waits until the database connection is ready (locally the server only starts after it connects)

---

## 6. Testing (Postman)

Import `postman/NutriCheck.postman_collection.json` into Postman (or download it from **/docs**), and import an environment from the `postman/` folder:

- `NutriCheck-local.postman_environment.json` → `http://localhost:8080` with the development key
- `NutriCheck-production.postman_environment.json` → the live Vercel URL; paste the real `API_KEY` into `apiKey`

Select the environment, then click **Run collection**. Run it in order: the Create request saves the new id, and the Update and Delete requests use it. From a terminal: `npm test` (local), or for the live site:
`npx newman run postman/NutriCheck.postman_collection.json -e postman/NutriCheck-production.postman_environment.json --env-var "apiKey=<the real key>"`

| Folder | Requests |
|---|---|
| 1. Read | all products, filter by grade, filter by group, invalid grade (400), sort by Nutri-Score, invalid sort (400), one product, not found (404) |
| 2. Search | search by keyword, no results, missing keyword (400) |
| 3. Create | valid product (201), invalid data (400), missing name (400), broken JSON (400), duplicate barcode (409), invalid barcode (400) |
| 4. Update | update new product (200), check it was saved, invalid data (400), duplicate barcode (409), not found (404) |
| 5. Delete | delete new product (200), check it is gone (404), not found (404) |
| 6. Suggestion box | suggest (201), invalid suggestion (400), list, filter pending, invalid filter (400), get one, not found (404), approve (200 + new product), check product exists, approve again (409), invalid status (400), delete (200), delete again (404), clean-up |
| 7. Security (API key) | create without a key (401), create with a wrong key (403), delete without a key (401), check the product was not deleted, approve a suggestion without a key (401), reading stays public (200) |
| 8. Other errors | unknown API route (404) |
| 9. Documentation | `/docs` page (200, HTML, lists the routes), download the collection (200) |
| 10. Authentication and roles | Helmet headers, add page and dashboard without login (302 → /login), wrong password and unknown user (same 401 message), short password on register (400), viewer login (HttpOnly cookie), viewer dashboard (200), viewer blocked from add / delete / approve (403), product not deleted, logout, dashboard needs login again |

**Result (final, Part 4):** 64 requests, 125 assertions, **0 failures**. (Phase 1: 35 / 69, Phase 2: 43 / 83, Part 3 final: 48 / 94.) Folder 10 registers a viewer test account `postman-viewer` on its first run; viewers cannot change any data. The collection removes the test data it creates, so the database ends with the same 195 products.

Screenshots of the Postman run and the matching rows in the Neon table editor are in the `screenshots/` folder.

---

## 7. Known limitations

- There is no limit on login attempts yet (rate limiting is planned).
- There is no password-reset or email verification; an administrator resets a password with `scripts/create-user.js`.
- Administrators can only be created from the terminal, not from the website.

---

## 8. Team

| Member | Main work |
|---|---|
| Emmanuel Okonkwo | Neon setup, Sequelize model, data import, read and search routes, update |
| Obioma Fortune | Add product form, delete, suggestion box testing, validation testing, Postman collection, screenshots |

---

## 9. Deployment (Vercel)

**Live site:** https://nutricheck-final.vercel.app

The app runs on **Vercel** as a serverless function and uses the same **Neon PostgreSQL** database, so the live site never reads the local JSON file.

How it is set up:

1. `vercel.json` sends every request to `server.js` (built with `@vercel/node`) and includes the `views/`, `public/`, `docs/` and `postman/` folders.
2. `server.js` **exports the app** (`module.exports = app`). It only calls `app.listen()` when run locally with `node server.js`; on Vercel, Vercel calls the app for each request.
3. A small middleware waits for the database connection (`sequelize.authenticate()` and `sync()` of the suggestions, users and sessions tables) before any route runs, because a serverless function has no start-up step.
4. `config/database.js` loads `pg` directly (`dialectModule`) so Vercel bundles it, and uses a small connection pool.
5. **Environment variables** are set in Vercel → Project → Settings → Environment Variables, never in GitHub:
   - `DATABASE_URL` – the Neon connection string
   - `API_KEY` – a long random secret for the protected API routes
   - `SESSION_SECRET` – a long random secret that signs the login cookie

To deploy: Vercel → **Add New → Project** → import the GitHub repo → add the two environment variables → **Deploy**. Every push to `main` deploys again automatically.

---

## 10. Future improvements

- Limit login attempts (rate limiting) and add password reset
- Let administrators manage users and roles from a page
- Paging for the long product list
- Uploading product images instead of pasting a link

Data: [Open Food Facts](https://world.openfoodfacts.org) (Open Database License).
