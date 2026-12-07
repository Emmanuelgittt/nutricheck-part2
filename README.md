# NutriCheck – WEB700 Project Part 3

**Team NutriCheck:** Emmanuel Okonkwo (121127252), Obioma Fortune (111118261)
**Course:** WEB700 – Web Programming, Seneca Polytechnic
**Trello:** https://trello.com/b/JjHscnz0/nutricheck-part-2

NutriCheck helps students and families compare grocery products by their **Nutri-Score (A to E)**, calories and sugar.

- **Part 1:** front-end site (HTML, CSS, JavaScript)
- **Part 2:** Express backend that read a local JSON file, with EJS pages and a search form
- **Part 3:** the data now lives in **Neon PostgreSQL**. Every route reads and writes the database through **Sequelize**, and users can **create, read, update and delete** products, with server-side validation.
- **New: Suggestion box.** Visitors can suggest products they want added, with nutrition values. Each suggestion is reviewed: **approving** it automatically adds it to the products table.

---

## 1. How to run

```
npm install
```

Create a file called `.env` in the project folder (copy `.env.example`) and paste your Neon connection string:

```
DATABASE_URL=postgresql://USER:PASSWORD@HOST.neon.tech/neondb?sslmode=require
```

`.env` is listed in `.gitignore`, so the password is never uploaded to GitHub.

Load the data into Neon (only needed once, or to reset the table):

```
node scripts/import-to-neon.js
```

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
├── public/                    ← style.css, placeholder.svg
├── postman/NutriCheck.postman_collection.json
├── .env.example               ← template for the connection string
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

**How the two tables connect:** approving a suggestion runs **one database transaction** that creates the row in `products` and sets the suggestion's `status` to `approved` and its `productId` to the new product's id. Either both changes are saved or neither is.

**Nested data decision:** in the JSON file, nutrition values were inside a nested `nutrition` object. We **flattened** them into separate number columns so they can be filtered and sorted with SQL. The `ingredients` array is kept as **JSONB** because we only display it.

---

## 4. Routes

### 4.1 Pages (EJS)

| Method | Route | What it does | Database query |
|---|---|---|---|
| GET | `/` | Home page with the product count | `Product.count()` |
| GET | `/products` | All products as cards. Filters: `?group=` and `?grade=` | `Product.findAll({ where, order })` |
| GET | `/products/add` | Form to add a product | – |
| POST | `/products/add` | Validates the form, then saves | `Product.create()` → redirect to the new product |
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

Base URL: `http://localhost:8080`

| Method | Route | Success | Errors |
|---|---|---|---|
| GET | `/api/products` | 200 `{ count, products }` | 400 if `grade` is not a–e |
| GET | `/api/products?grade=a&group=Beverages` | 200, filtered list | |
| GET | `/api/products/:id` | 200, one product | 404 `{ error }` |
| GET | `/api/search?keyword=quaker` | 200 `{ keyword, count, results }` | 400 if keyword is missing |
| POST | `/api/products` | 201 `{ message, product }` | 400 `{ error, details[] }` |
| PUT | `/api/products/:id` | 200 `{ message, product }` | 400 validation, 404 not found |
| DELETE | `/api/products/:id` | 200 `{ message, id }` | 404 not found |
| GET | `/api/suggestions?status=pending` | 200 `{ count, suggestions }` | 400 if status is not valid |
| GET | `/api/suggestions/:id` | 200, one suggestion | 404 |
| POST | `/api/suggestions` | 201 `{ message, suggestion }` (status "pending") | 400 validation |
| PATCH | `/api/suggestions/:id` with `{ "status": "approved" }` or `"rejected"` | 200 (approved also returns the new `product`) | 400 bad status, 404 not found, 409 already reviewed |
| DELETE | `/api/suggestions/:id` | 200 | 404 |
| any | unknown `/api/...` route | | 404 `{ error }` |

**Create example:** `POST /api/products`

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

## 5. Server-side validation

The same `validateProduct()` function checks data from both the HTML forms and the API, before anything is saved:

- **name** is required, max 200 characters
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
- the server only starts after it connects to the database

---

## 6. Testing (Postman)

Import `postman/NutriCheck.postman_collection.json` into Postman, start the server, then click **Run collection**. Run it in order: the Create request saves the new id, and the Update and Delete requests use it.

| Folder | Requests |
|---|---|
| 1. Read | all products, filter by grade, filter by group, invalid grade (400), one product, not found (404) |
| 2. Search | search by keyword, no results, missing keyword (400) |
| 3. Create | valid product (201), invalid data (400), missing name (400), broken JSON (400) |
| 4. Update | update new product (200), check it was saved, invalid data (400), not found (404) |
| 5. Delete | delete new product (200), check it is gone (404), not found (404) |
| 6. Suggestion box | suggest (201), invalid suggestion (400), list, filter pending, invalid filter (400), get one, not found (404), approve (200 + new product), check product exists, approve again (409), invalid status (400), delete (200), delete again (404), clean-up |
| 7. Other errors | unknown API route (404) |

**Result:** 35 requests, 69 assertions, **0 failures**. The collection removes the test data it creates, so the database ends with the same 195 products.

Screenshots of the Postman run and the matching rows in the Neon table editor are in the `screenshots/` folder.

---

## 7. Known limitation

Anyone can approve, edit or delete right now, because there are no user accounts yet. Part 4 (security) will add login, so that only admins can approve suggestions or change products.

---

## 8. Team

| Member | Main work |
|---|---|
| Emmanuel Okonkwo | Neon setup, Sequelize model, data import, read and search routes, update |
| Obioma Fortune | Add product form, delete, suggestion box testing, validation testing, Postman collection, screenshots |

Data: [Open Food Facts](https://world.openfoodfacts.org) (Open Database License).
