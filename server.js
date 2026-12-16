/******************************************************************************
 * NutriCheck - WEB700 Project (Parts 3 and 4)
 * Team NutriCheck: Emmanuel Okonkwo (121127252), Obioma Fortune (111118261)
 *
 * Express server that reads and writes grocery products in our Neon
 * PostgreSQL database using Sequelize. It serves:
 *   - EJS pages for people (browse, search, filter, add, edit, delete)
 *   - JSON API routes for code and Postman (full CRUD)
 *   - /docs: an EJS page documenting every route, with the Postman collection
 * Part 4 security:
 *   - users table with bcrypt password hashes, login / logout / register
 *   - sessions stored in Neon (connect-session-sequelize), secure cookies
 *   - roles: admin (changes data) and viewer (signed-in, read-only)
 *   - requireLogin / requireAdmin middleware protect the pages
 *   - Helmet security headers
 * API routes that change data need an API key (x-api-key header).
 * All input is validated on the server before it reaches the database.
 ******************************************************************************/

const express = require("express");
const path = require("path");
const crypto = require("crypto");
const helmet = require("helmet");
const session = require("express-session");
const SequelizeStore = require("connect-session-sequelize")(session.Store);
const bcrypt = require("bcryptjs");
const API_ROUTES = require("./docs/api-routes");
const { Op, fn, col } = require("sequelize");
const sequelize = require("./config/database");
const Product = require("./models/Product");
const Suggestion = require("./models/Suggestion");
const User = require("./models/User");
const { requireLogin, requireAdmin } = require("./middleware/auth");

const app = express();
const HTTP_PORT = process.env.PORT || 8080;
const IN_PRODUCTION = Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";

app.set("trust proxy", 1); // correct http/https in /docs links when deployed behind a host
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Helmet: security headers on every response (CSP, X-Content-Type-Options,
// X-Frame-Options, Referrer-Policy, HSTS ...). Product photos come from
// Open Food Facts, so images may load from https: sites.
app.use(
    helmet({
        contentSecurityPolicy: {
            directives: {
                "img-src": ["'self'", "data:", "https:"],
                "upgrade-insecure-requests": IN_PRODUCTION ? [] : null,
            },
        },
    })
);

app.use(express.urlencoded({ extended: true })); // read HTML form data into req.body
app.use(express.json()); // read JSON bodies (Postman / API) into req.body
app.use(express.static(path.join(__dirname, "public"))); // CSS and images

// ===========================================================================
// Helpers
// ===========================================================================

const GRADES = ["a", "b", "c", "d", "e"];
const NUTRITION_FIELDS = ["calories", "fat", "saturatedFat", "carbohydrates", "sugars", "fiber", "proteins", "salt"];
const NUTRITION_LABELS = {
    calories: "Calories", fat: "Fat", saturatedFat: "Saturated fat", carbohydrates: "Carbohydrates",
    sugars: "Sugars", fiber: "Fibre", proteins: "Protein", salt: "Salt",
};

/** Builds a WHERE clause from optional search and filter values. */
const buildWhere = ({ keyword, group, grade }) => {
    const where = {};
    if (keyword) {
        // ILIKE = case-insensitive LIKE in PostgreSQL
        where[Op.or] = [
            { name: { [Op.iLike]: `%${keyword}%` } },
            { brand: { [Op.iLike]: `%${keyword}%` } },
        ];
    }
    if (group) where.foodGroup = group;
    if (grade) where.nutriScore = grade;
    return where;
};

/** Distinct food groups, sorted A to Z, for the filter dropdown. */
const getFoodGroups = async () => {
    const rows = await Product.findAll({
        attributes: [[fn("DISTINCT", col("foodGroup")), "foodGroup"]],
        where: { foodGroup: { [Op.ne]: null } },
        order: [["foodGroup", "ASC"]],
        raw: true,
    });
    return rows.map((r) => r.foodGroup);
};

/** Reads ?group= and ?grade= and keeps only valid values. */
const readFilters = (query, foodGroups) => ({
    group: typeof query.group === "string" && foodGroups.includes(query.group) ? query.group : "",
    grade: typeof query.grade === "string" && GRADES.includes(query.grade) ? query.grade : "",
    sort: typeof query.sort === "string" && SORTS[query.sort] ? query.sort : "name",
});

/** Sort options for the products page and /api/products (?sort=). */
const SORTS = {
    name: { label: "Name (A–Z)", order: [["name", "ASC"]] },
    grade: { label: "Nutri-Score (A first)", order: [["nutriScore", "ASC NULLS LAST"], ["name", "ASC"]] },
    calories: { label: "Calories (lowest first)", order: [["calories", "ASC NULLS LAST"], ["name", "ASC"]] },
    sugars: { label: "Sugar (lowest first)", order: [["sugars", "ASC NULLS LAST"], ["name", "ASC"]] },
};

/**
 * Checks if another product already uses this barcode.
 * Returns that product, or null. exceptId skips the product being edited.
 */
const findBarcodeOwner = async (barcode, exceptId) => {
    if (!barcode) return null;
    const where = { barcode };
    if (exceptId) where.id = { [Op.ne]: exceptId };
    return Product.findOne({ where });
};

const barcodeMessage = (barcode, owner) =>
    `Barcode ${barcode} is already used by "${owner.name}" (${owner.id}).`;

/** Creates the next id, e.g. nc-196, by looking at the highest id in the table. */
const nextProductId = async () => {
    const rows = await Product.findAll({ attributes: ["id"], raw: true });
    const highest = rows.reduce((max, r) => {
        const n = parseInt(String(r.id).replace("nc-", ""), 10);
        return Number.isNaN(n) ? max : Math.max(max, n);
    }, 0);
    return `nc-${String(highest + 1).padStart(3, "0")}`;
};

/** Turns a text box value into a number, null if empty, or NaN if invalid. */
const toNumber = (value) => {
    if (value === undefined || value === null || String(value).trim() === "") return null;
    return Number(value);
};

/** Accepts ingredients as an array (API) or comma-separated text (form). */
const toIngredients = (value) => {
    if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
    if (typeof value === "string") return value.split(",").map((v) => v.trim()).filter(Boolean);
    return [];
};

/**
 * Server-side validation for create and update.
 * Returns { data, errors }: data is the clean object to save,
 * errors is a list of messages (empty when everything is valid).
 */
const validateProduct = (input) => {
    const errors = [];
    const text = (v) => (v === undefined || v === null ? "" : String(v).trim());

    const name = text(input.name);
    if (!name) errors.push("Product name is required.");
    else if (name.length > 200) errors.push("Product name must be 200 characters or less.");

    const barcode = text(input.barcode);
    if (barcode && !/^\d{8,14}$/.test(barcode)) errors.push("Barcode must be 8 to 14 digits (numbers only).");

    const brand = text(input.brand);
    if (brand.length > 200) errors.push("Brand must be 200 characters or less.");

    const quantity = text(input.quantity);
    if (quantity.length > 50) errors.push("Quantity must be 50 characters or less.");

    const foodGroup = text(input.foodGroup);
    if (foodGroup.length > 100) errors.push("Food group must be 100 characters or less.");

    const nutriScore = text(input.nutriScore).toLowerCase();
    if (nutriScore && !GRADES.includes(nutriScore)) errors.push("Nutri-Score must be A, B, C, D or E.");

    const novaGroup = toNumber(input.novaGroup);
    if (novaGroup !== null && (!Number.isInteger(novaGroup) || novaGroup < 1 || novaGroup > 4)) {
        errors.push("NOVA group must be a whole number from 1 to 4.");
    }

    const image = text(input.image);
    if (image && !/^https?:\/\/\S+$/i.test(image)) errors.push("Image must be a web address starting with http:// or https://.");

    const nutrition = {};
    NUTRITION_FIELDS.forEach((field) => {
        const value = toNumber(input[field]);
        if (value !== null && (Number.isNaN(value) || value < 0)) {
            errors.push(`${NUTRITION_LABELS[field]} must be a number that is 0 or more.`);
        } else if (value !== null && field === "calories" && value > 1000) {
            errors.push("Calories must be 1000 or less (per 100 g).");
        } else if (value !== null && field !== "calories" && value > 100) {
            errors.push(`${NUTRITION_LABELS[field]} must be 100 g or less (per 100 g).`);
        }
        nutrition[field] = value === null || Number.isNaN(value) ? null : Math.round(value * 100) / 100;
    });

    const data = {
        name,
        barcode: barcode || null,
        brand: brand || null,
        quantity: quantity || null,
        foodGroup: foodGroup || null,
        nutriScore: nutriScore || null,
        novaGroup,
        image: image || null,
        imageSmall: image || null,
        ...nutrition,
        ingredients: toIngredients(input.ingredients),
    };
    return { data, errors };
};

/** Validates a suggestion: the same product rules, plus the note and name of the person. */
const validateSuggestion = (input) => {
    const { data, errors } = validateProduct(input);
    const note = input.note === undefined || input.note === null ? "" : String(input.note).trim();
    const submittedBy = input.submittedBy === undefined || input.submittedBy === null ? "" : String(input.submittedBy).trim();
    if (note.length > 500) errors.push("Note must be 500 characters or less.");
    if (submittedBy.length > 100) errors.push("Your name must be 100 characters or less.");
    delete data.imageSmall;
    return { data: { ...data, note: note || null, submittedBy: submittedBy || null }, errors };
};

/** Turns an approved suggestion into a new row in the products table. */
const approveSuggestion = async (suggestion) => {
    const fields = ["name", "brand", "quantity", "foodGroup", "nutriScore", "novaGroup", "image",
        ...NUTRITION_FIELDS, "ingredients"];
    const values = {};
    fields.forEach((f) => { values[f] = suggestion[f]; });
    // Run both changes in one transaction: either both are saved or neither is
    return sequelize.transaction(async (t) => {
        const product = await Product.create(
            { id: await nextProductId(), ...values, imageSmall: values.image },
            { transaction: t }
        );
        await suggestion.update({ status: "approved", productId: product.id }, { transaction: t });
        return product;
    });
};

const STATUSES = ["pending", "approved", "rejected"];

/** Finds a suggestion by its number id. Ids that are not whole numbers simply count as "not found". */
const findSuggestion = (id) => (/^\d+$/.test(String(id)) ? Suggestion.findByPk(Number(id)) : Promise.resolve(null));

/** Product values in the shape the form expects (ingredients as text). */
const toFormValues = (p) => ({
    ...p,
    ingredients: Array.isArray(p.ingredients) ? p.ingredients.join(", ") : p.ingredients || "",
});

// ---------------------------------------------------------------------------
// Database start-up
// Connect once and make sure the suggestions table exists. Every request waits
// for this, so it also works on Vercel, where there is no start-up step.
// ---------------------------------------------------------------------------
// Sessions are saved in a "sessions" table in Neon, so a login survives
// restarts and works on Vercel (where each request can hit a new instance).
const sessionStore = new SequelizeStore({
    db: sequelize,
    tableName: "sessions",
    checkExpirationInterval: 15 * 60 * 1000, // remove expired sessions every 15 min
    expiration: 2 * 60 * 60 * 1000, // 2 hours
});

// sync() only creates missing tables; it never deletes data
const startDatabase = () =>
    sequelize.authenticate()
        .then(() => Promise.all([Suggestion.sync(), User.sync(), sessionStore.sync()]));

let dbReady = startDatabase();
dbReady.catch(() => {}); // the error is handled below (locally) or per request (Vercel)

app.use((req, res, next) => {
    dbReady.then(() => next()).catch((err) => {
        dbReady = startDatabase(); // try again on the next request
        dbReady.catch(() => {});
        next(err);
    });
});

if (IN_PRODUCTION && !process.env.SESSION_SECRET) {
    console.warn("SESSION_SECRET is not set - set it in the host's environment variables.");
}

app.use(
    session({
        name: "nutricheck.sid",
        secret: process.env.SESSION_SECRET || "nutricheck-dev-session-secret",
        store: sessionStore,
        resave: false,
        saveUninitialized: false, // no cookie until someone signs in
        cookie: {
            httpOnly: true, // JavaScript in the page cannot read the cookie
            secure: IN_PRODUCTION, // only sent over HTTPS when deployed
            sameSite: "lax", // not sent on cross-site form posts
            maxAge: 2 * 60 * 60 * 1000, // session expires after 2 hours
        },
    })
);

// Make the signed-in user available to every EJS view as "user"
app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    res.locals.isAdmin = Boolean(req.session.user && req.session.user.role === "admin");
    next();
});

// ---------------------------------------------------------------------------
// API security (Phase 2)
// Routes that change data through the API need the header  x-api-key: <key>.
// The key comes from API_KEY in .env (or the host's settings when deployed).
// Reading data and sending a suggestion stay public.
// ---------------------------------------------------------------------------
const DEV_API_KEY = "nutricheck-dev-key";
const API_KEY = process.env.API_KEY || DEV_API_KEY;

/** Compares two strings in constant time, so the key can't be guessed by timing. */
const sameKey = (a, b) => {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Middleware: lets the request through only with the right API key. */
const requireApiKey = (req, res, next) => {
    const key = req.get("x-api-key");
    if (!key) {
        return res.status(401).json({ error: "API key required. Send it in the x-api-key header." });
    }
    if (!sameKey(key, API_KEY)) {
        return res.status(403).json({ error: "API key is not valid." });
    }
    next();
};

// ===========================================================================
// HTML pages (EJS)
// ===========================================================================

// ---------------------------------------------------------------------------
// Authentication (Part 4)
// ---------------------------------------------------------------------------

const LOGIN_ERROR = "Invalid username or password."; // same message for both cases

// Login form
app.get("/login", (req, res) => {
    if (req.session.user) return res.redirect("/dashboard");
    res.render("login", { error: null, username: "" });
});

// Check the username and password, then start a session
app.post("/login", async (req, res, next) => {
    try {
        const username = String(req.body.username || "").trim().toLowerCase();
        const password = String(req.body.password || "");
        const user = username ? await User.findOne({ where: { username } }) : null;
        // bcrypt.compare hashes the typed password and compares it with the stored hash
        const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
        if (!ok) {
            return res.status(401).render("login", { error: LOGIN_ERROR, username });
        }
        const returnTo = req.session.returnTo || "/dashboard";
        // new session id after login, so an old (possibly stolen) id is useless
        req.session.regenerate((err) => {
            if (err) return next(err);
            req.session.user = { id: user.id, name: user.name, username: user.username, role: user.role };
            req.session.save((saveErr) => (saveErr ? next(saveErr) : res.redirect(returnTo)));
        });
    } catch (err) {
        next(err);
    }
});

// Register: anyone can create a viewer account (admins are created by script)
app.get("/register", (req, res) => {
    if (req.session.user) return res.redirect("/dashboard");
    res.render("register", { errors: [], values: {} });
});

app.post("/register", async (req, res, next) => {
    try {
        const name = String(req.body.name || "").trim();
        const username = String(req.body.username || "").trim().toLowerCase();
        const password = String(req.body.password || "");
        const confirm = String(req.body.confirm || "");
        const errors = [];
        if (!name || name.length > 100) errors.push("Name is required (max 100 characters).");
        if (!/^[a-z0-9_.-]{3,50}$/.test(username)) errors.push("Username must be 3-50 characters: letters, numbers, _ . or -.");
        if (password.length < 8) errors.push("Password must be at least 8 characters.");
        if (password !== confirm) errors.push("The two passwords do not match.");
        if (!errors.length && (await User.findOne({ where: { username } }))) errors.push("That username is already taken.");
        if (errors.length) {
            return res.status(400).render("register", { errors, values: { name, username } });
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const user = await User.create({ name, username, passwordHash, role: "viewer" });
        req.session.regenerate((err) => {
            if (err) return next(err);
            req.session.user = { id: user.id, name: user.name, username: user.username, role: user.role };
            req.session.save((saveErr) => (saveErr ? next(saveErr) : res.redirect("/dashboard?welcome=1")));
        });
    } catch (err) {
        next(err);
    }
});

// Logout: delete the session in Neon and clear the cookie
app.post("/logout", (req, res, next) => {
    req.session.destroy((err) => {
        if (err) return next(err);
        res.clearCookie("nutricheck.sid");
        res.redirect("/?loggedout=1");
    });
});

// Dashboard: any signed-in user; admins see more
app.get("/dashboard", requireLogin, async (req, res, next) => {
    try {
        const [products, pending, gradeA] = await Promise.all([
            Product.count(),
            Suggestion.count({ where: { status: "pending" } }),
            Product.count({ where: { nutriScore: "a" } }),
        ]);
        const stats = { products, pending, gradeA };
        if (res.locals.isAdmin) {
            stats.users = await User.count();
            stats.admins = await User.count({ where: { role: "admin" } });
        }
        res.render("dashboard", { stats, welcome: Boolean(req.query.welcome) });
    } catch (err) {
        next(err);
    }
});

// Home page
app.get("/", async (req, res, next) => {
    try {
        const total = await Product.count(); // SELECT COUNT(*) FROM products
        res.render("index", { total, loggedOut: Boolean(req.query.loggedout) });
    } catch (err) {
        next(err);
    }
});

// All products as cards, with optional filters, e.g. /products?grade=a
app.get("/products", async (req, res, next) => {
    try {
        const foodGroups = await getFoodGroups();
        const { group, grade, sort } = readFilters(req.query, foodGroups);
        const products = await Product.findAll({
            where: buildWhere({ group, grade }),
            order: SORTS[sort].order,
        });
        const total = await Product.count();
        res.render("products", {
            products, total, foodGroups, group, grade, sort, sorts: SORTS,
            message: req.query.deleted ? `"${req.query.deleted}" was deleted.` : null,
        });
    } catch (err) {
        next(err);
    }
});

// Form to add a new product (must come before /products/:id)
app.get("/products/add", requireAdmin, (req, res) => {
    res.render("product-form", { mode: "add", values: {}, errors: [] });
});

// Save a new product: validate, then INSERT
app.post("/products/add", requireAdmin, async (req, res, next) => {
    try {
        const { data, errors } = validateProduct(req.body);
        if (errors.length) {
            return res.status(400).render("product-form", { mode: "add", values: req.body, errors });
        }
        const owner = await findBarcodeOwner(data.barcode);
        if (owner) {
            return res.status(409).render("product-form", {
                mode: "add", values: req.body, errors: [barcodeMessage(data.barcode, owner)],
            });
        }
        const product = await Product.create({ id: await nextProductId(), ...data });
        res.redirect(`/products/${product.id}?created=1`);
    } catch (err) {
        next(err);
    }
});

// One product's details page
app.get("/products/:id", async (req, res, next) => {
    try {
        const product = await Product.findByPk(req.params.id); // SELECT ... WHERE id = ?
        if (!product) return res.status(404).render("404", { url: req.originalUrl });
        const message = req.query.created ? "Product added." : req.query.updated ? "Product updated." : null;
        res.render("product", { p: product, message });
    } catch (err) {
        next(err);
    }
});

// Form to edit a product, filled in with its current values
app.get("/products/:id/edit", requireAdmin, async (req, res, next) => {
    try {
        const product = await Product.findByPk(req.params.id);
        if (!product) return res.status(404).render("404", { url: req.originalUrl });
        res.render("product-form", { mode: "edit", values: toFormValues(product.toJSON()), errors: [] });
    } catch (err) {
        next(err);
    }
});

// Save changes: validate, then UPDATE
app.post("/products/:id/edit", requireAdmin, async (req, res, next) => {
    try {
        const product = await Product.findByPk(req.params.id);
        if (!product) return res.status(404).render("404", { url: req.originalUrl });
        const { data, errors } = validateProduct(req.body);
        if (errors.length) {
            return res.status(400).render("product-form", {
                mode: "edit", values: { ...req.body, id: product.id }, errors,
            });
        }
        const owner = await findBarcodeOwner(data.barcode, product.id);
        if (owner) {
            return res.status(409).render("product-form", {
                mode: "edit", values: { ...req.body, id: product.id }, errors: [barcodeMessage(data.barcode, owner)],
            });
        }
        await product.update(data);
        res.redirect(`/products/${product.id}?updated=1`);
    } catch (err) {
        next(err);
    }
});

// Delete a product (form uses POST because HTML forms cannot send DELETE)
app.post("/products/:id/delete", requireAdmin, async (req, res, next) => {
    try {
        const product = await Product.findByPk(req.params.id);
        if (!product) return res.status(404).render("404", { url: req.originalUrl });
        const name = product.name;
        await product.destroy(); // DELETE FROM products WHERE id = ?
        res.redirect(`/products?deleted=${encodeURIComponent(name)}`);
    } catch (err) {
        next(err);
    }
});

// ---------------------------------------------------------------- Suggestion box

// Form where visitors suggest a product
app.get("/suggestions/new", (req, res) => {
    res.render("suggestion-form", { values: {}, errors: [] });
});

// Save a suggestion: validate, then INSERT with status "pending"
app.post("/suggestions", async (req, res, next) => {
    try {
        const { data, errors } = validateSuggestion(req.body);
        if (errors.length) {
            return res.status(400).render("suggestion-form", { values: req.body, errors });
        }
        await Suggestion.create({ ...data, status: "pending" });
        res.redirect("/suggestions?thanks=1");
    } catch (err) {
        next(err);
    }
});

// List suggestions, newest first, with a status filter: /suggestions?status=pending
app.get("/suggestions", requireLogin, async (req, res, next) => {
    try {
        const status = STATUSES.includes(req.query.status) ? req.query.status : "";
        const suggestions = await Suggestion.findAll({
            where: status ? { status } : {},
            order: [["createdAt", "DESC"]],
        });
        let message = null;
        if (req.query.thanks) message = "Thank you! Your suggestion was sent and is waiting for review.";
        if (req.query.approved) message = `Suggestion approved and added as product ${req.query.approved}.`;
        if (req.query.rejected) message = "Suggestion rejected.";
        if (req.query.removed) message = "Suggestion deleted.";
        res.render("suggestions", { suggestions, status, message });
    } catch (err) {
        next(err);
    }
});

// Approve: create the product, mark the suggestion approved
app.post("/suggestions/:id/approve", requireAdmin, async (req, res, next) => {
    try {
        const suggestion = await findSuggestion(req.params.id);
        if (!suggestion) return res.status(404).render("404", { url: req.originalUrl });
        if (suggestion.status !== "pending") return res.redirect("/suggestions");
        const product = await approveSuggestion(suggestion);
        res.redirect(`/suggestions?approved=${product.id}`);
    } catch (err) {
        next(err);
    }
});

// Reject: keep the record but mark it rejected
app.post("/suggestions/:id/reject", requireAdmin, async (req, res, next) => {
    try {
        const suggestion = await findSuggestion(req.params.id);
        if (!suggestion) return res.status(404).render("404", { url: req.originalUrl });
        await suggestion.update({ status: "rejected" });
        res.redirect("/suggestions?rejected=1");
    } catch (err) {
        next(err);
    }
});

// Delete a suggestion completely
app.post("/suggestions/:id/delete", requireAdmin, async (req, res, next) => {
    try {
        const suggestion = await findSuggestion(req.params.id);
        if (!suggestion) return res.status(404).render("404", { url: req.originalUrl });
        await suggestion.destroy();
        res.redirect("/suggestions?removed=1");
    } catch (err) {
        next(err);
    }
});

// Search form
app.get("/search", (req, res) => {
    res.render("search", { keyword: "", results: [], error: null, searched: false });
});

// Process the search form
app.post("/search", async (req, res, next) => {
    try {
        const keyword = (req.body.keyword || "").trim();
        if (!keyword) {
            return res.status(400).render("search", {
                keyword: "", results: [], error: "Please enter a search keyword.", searched: false,
            });
        }
        const results = await Product.findAll({ where: buildWhere({ keyword }), order: [["name", "ASC"]] });
        res.render("search", { keyword, results, error: null, searched: true });
    } catch (err) {
        next(err);
    }
});

// ===========================================================================
// JSON API (used by Postman)
// ===========================================================================

// READ all, with optional filters: /api/products?grade=a&group=Beverages
app.get("/api/products", async (req, res, next) => {
    try {
        const grade = typeof req.query.grade === "string" ? req.query.grade.toLowerCase() : "";
        if (grade && !GRADES.includes(grade)) {
            return res.status(400).json({ error: "grade must be a, b, c, d or e." });
        }
        const group = typeof req.query.group === "string" ? req.query.group.trim() : "";
        const sort = typeof req.query.sort === "string" ? req.query.sort : "";
        if (sort && !SORTS[sort]) {
            return res.status(400).json({ error: `sort must be one of: ${Object.keys(SORTS).join(", ")}.` });
        }
        const order = sort ? SORTS[sort].order : [["id", "ASC"]];
        const products = await Product.findAll({ where: buildWhere({ group, grade }), order });
        res.json({ count: products.length, products });
    } catch (err) {
        next(err);
    }
});

// SEARCH by name or brand: /api/search?keyword=quaker
app.get("/api/search", async (req, res, next) => {
    try {
        const keyword = typeof req.query.keyword === "string" ? req.query.keyword.trim() : "";
        if (!keyword) {
            return res.status(400).json({ error: "Please provide a keyword, e.g. /api/search?keyword=quaker" });
        }
        const results = await Product.findAll({ where: buildWhere({ keyword }), order: [["name", "ASC"]] });
        res.json({ keyword, count: results.length, results });
    } catch (err) {
        next(err);
    }
});

// READ one: /api/products/nc-001
app.get("/api/products/:id", async (req, res, next) => {
    try {
        const product = await Product.findByPk(req.params.id);
        if (!product) return res.status(404).json({ error: `Product not found: ${req.params.id}` });
        res.json(product);
    } catch (err) {
        next(err);
    }
});

// CREATE: POST /api/products with a JSON body
app.post("/api/products", requireApiKey, async (req, res, next) => {
    try {
        const { data, errors } = validateProduct(req.body || {});
        if (errors.length) return res.status(400).json({ error: "Validation failed", details: errors });
        const owner = await findBarcodeOwner(data.barcode);
        if (owner) return res.status(409).json({ error: "Duplicate barcode", details: [barcodeMessage(data.barcode, owner)] });
        const product = await Product.create({ id: await nextProductId(), ...data });
        res.status(201).json({ message: "Product created", product });
    } catch (err) {
        next(err);
    }
});

// UPDATE: PUT /api/products/:id with the fields to change
app.put("/api/products/:id", requireApiKey, async (req, res, next) => {
    try {
        const product = await Product.findByPk(req.params.id);
        if (!product) return res.status(404).json({ error: `Product not found: ${req.params.id}` });
        // Start from the current values, apply the changes, then validate the result
        const merged = { ...product.toJSON(), ...(req.body || {}) };
        const { data, errors } = validateProduct(merged);
        if (errors.length) return res.status(400).json({ error: "Validation failed", details: errors });
        const owner = await findBarcodeOwner(data.barcode, product.id);
        if (owner) return res.status(409).json({ error: "Duplicate barcode", details: [barcodeMessage(data.barcode, owner)] });
        if (req.body && req.body.image === undefined) data.imageSmall = product.imageSmall; // keep existing thumbnail
        await product.update(data);
        res.json({ message: "Product updated", product });
    } catch (err) {
        next(err);
    }
});

// DELETE: DELETE /api/products/:id
app.delete("/api/products/:id", requireApiKey, async (req, res, next) => {
    try {
        const product = await Product.findByPk(req.params.id);
        if (!product) return res.status(404).json({ error: `Product not found: ${req.params.id}` });
        await product.destroy();
        res.json({ message: "Product deleted", id: req.params.id });
    } catch (err) {
        next(err);
    }
});

// ---------------------------------------------------------------- Suggestions API

// READ all suggestions, optional ?status=pending|approved|rejected
app.get("/api/suggestions", async (req, res, next) => {
    try {
        const status = typeof req.query.status === "string" ? req.query.status : "";
        if (status && !STATUSES.includes(status)) {
            return res.status(400).json({ error: "status must be pending, approved or rejected." });
        }
        const suggestions = await Suggestion.findAll({ where: status ? { status } : {}, order: [["createdAt", "DESC"]] });
        res.json({ count: suggestions.length, suggestions });
    } catch (err) {
        next(err);
    }
});

// READ one suggestion
app.get("/api/suggestions/:id", async (req, res, next) => {
    try {
        const suggestion = await findSuggestion(req.params.id);
        if (!suggestion) return res.status(404).json({ error: `Suggestion not found: ${req.params.id}` });
        res.json(suggestion);
    } catch (err) {
        next(err);
    }
});

// CREATE a suggestion
app.post("/api/suggestions", async (req, res, next) => {
    try {
        const { data, errors } = validateSuggestion(req.body || {});
        if (errors.length) return res.status(400).json({ error: "Validation failed", details: errors });
        const suggestion = await Suggestion.create({ ...data, status: "pending" });
        res.status(201).json({ message: "Suggestion received", suggestion });
    } catch (err) {
        next(err);
    }
});

// UPDATE status: PATCH /api/suggestions/:id with { "status": "approved" } or "rejected"
app.patch("/api/suggestions/:id", requireApiKey, async (req, res, next) => {
    try {
        const suggestion = await findSuggestion(req.params.id);
        if (!suggestion) return res.status(404).json({ error: `Suggestion not found: ${req.params.id}` });
        const status = req.body && req.body.status;
        if (!["approved", "rejected"].includes(status)) {
            return res.status(400).json({ error: 'status must be "approved" or "rejected".' });
        }
        if (suggestion.status !== "pending") {
            return res.status(409).json({ error: `This suggestion was already ${suggestion.status}.` });
        }
        if (status === "approved") {
            const product = await approveSuggestion(suggestion);
            return res.json({ message: "Suggestion approved", suggestion, product });
        }
        await suggestion.update({ status: "rejected" });
        res.json({ message: "Suggestion rejected", suggestion });
    } catch (err) {
        next(err);
    }
});

// DELETE a suggestion
app.delete("/api/suggestions/:id", requireApiKey, async (req, res, next) => {
    try {
        const suggestion = await findSuggestion(req.params.id);
        if (!suggestion) return res.status(404).json({ error: `Suggestion not found: ${req.params.id}` });
        await suggestion.destroy();
        res.json({ message: "Suggestion deleted", id: Number(req.params.id) });
    } catch (err) {
        next(err);
    }
});

// ===========================================================================
// API documentation (EJS) - every route, runnable in Postman
// ===========================================================================

// /docs: one page that documents all routes (built from docs/api-routes.js)
app.get("/docs", (req, res) => {
    const baseUrl = `${req.protocol}://${req.get("host")}`;
    res.render("docs", { routes: API_ROUTES, baseUrl, usingDevKey: API_KEY === DEV_API_KEY });
});

// Download the Postman collection to import and run every route
app.get("/docs/postman-collection.json", (req, res) => {
    res.download(path.join(__dirname, "postman", "NutriCheck.postman_collection.json"), "NutriCheck.postman_collection.json");
});

// ===========================================================================
// 404 and error handling (must be last)
// ===========================================================================

app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
    }
    res.status(404).render("404", { url: req.originalUrl });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    console.error("Server error:", err.message);
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ error: "Request body is not valid JSON." });
    }
    if (req.path.startsWith("/api/")) {
        return res.status(500).json({ error: "Something went wrong on the server." });
    }
    res.status(500).render("error", { message: "Something went wrong on the server. Please try again." });
});

// ===========================================================================
// Start
// Locally: connect to Neon, then listen on HTTP_PORT.
// On Vercel: there is no app.listen - Vercel imports this file and calls the
// exported app for each request (see vercel.json).
// ===========================================================================

if (require.main === module) {
    dbReady
        .then(() => {
            console.log("Connected to Neon PostgreSQL.");
            if (API_KEY === DEV_API_KEY) console.log("Note: using the development API key. Set API_KEY in .env before deploying.");
            app.listen(HTTP_PORT, () => console.log(`NutriCheck running at http://localhost:${HTTP_PORT}`));
        })
        .catch((err) => {
            console.error("Could not connect to the database:", err.message);
            process.exit(1);
        });
}

module.exports = app;
