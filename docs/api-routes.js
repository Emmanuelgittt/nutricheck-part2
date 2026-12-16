/******************************************************************************
 * NutriCheck route list - used to build the /docs page.
 * Every API route here has a matching request in
 * postman/NutriCheck.postman_collection.json (folder shown in "postman").
 * When we add or change a route, we update it here AND in Postman.
 ******************************************************************************/

const productExample = {
    name: "Greek Yogurt Plain",
    barcode: "0056800098502",
    brand: "Oikos",
    quantity: "650 g",
    foodGroup: "Milk and dairy products",
    nutriScore: "a",
    novaGroup: 1,
    calories: 59,
    sugars: 3.6,
    fat: 0.4,
    proteins: 10,
    salt: 0.1,
    ingredients: "milk, live cultures",
};

// A shortened product as the API returns it (used in the example responses)
const productResponse = {
    id: "nc-001",
    barcode: "6111246721261",
    name: "Fromage Blanc Nature",
    brand: "Milky Food Professional",
    quantity: "1 kg",
    foodGroup: "Milk and dairy products",
    nutriScore: "b",
    novaGroup: 1,
    calories: 75,
    sugars: 3.8,
    "...": "other nutrition fields, ingredients, createdAt, updatedAt",
};

module.exports = [
    {
        group: "Products API",
        routes: [
            {
                method: "GET", path: "/api/products", auth: false, postman: "1. Read",
                description: "All products. Optional filters: ?grade=a..e and ?group=<food group>. Optional ?sort=name|grade|calories|sugars.",
                example: "/api/products?grade=a&sort=calories",
                responses: ["200 { count, products }", "400 grade is not a–e", "400 unknown sort"],
                responseExample: { count: 195, products: [productResponse, "..."] },
            },
            {
                method: "GET", path: "/api/products/:id", auth: false, postman: "1. Read",
                description: "One product by id.",
                example: "/api/products/nc-001",
                responses: ["200 product", "404 product not found"],
                responseExample: productResponse,
            },
            {
                method: "GET", path: "/api/search", auth: false, postman: "2. Search",
                description: "Search by name or brand (case-insensitive). ?keyword= is required.",
                example: "/api/search?keyword=choco",
                responses: ["200 { keyword, count, results }", "400 keyword missing"],
                responseExample: { keyword: "choco", count: 14, results: ["...products..."] },
            },
            {
                method: "POST", path: "/api/products", auth: true, postman: "3. Create",
                description: "Add a product. The server validates every field, checks the barcode is not already used, and gives it the next id.",
                body: productExample,
                responses: ["201 { message, product }", "400 { error, details }", "409 duplicate barcode", "401 no API key", "403 wrong API key"],
                responseExample: { error: "Validation failed", details: ["Product name is required.", "Sugars must be 100 g or less (per 100 g)."] },
                responseLabel: "Example 400 response",
            },
            {
                method: "PUT", path: "/api/products/:id", auth: true, postman: "4. Update",
                description: "Change any fields of a product; the result is validated again.",
                body: { sugars: 4.2, nutriScore: "b" },
                responses: ["200 { message, product }", "400 validation", "404 not found", "409 duplicate barcode", "401 / 403 API key"],
                responseExample: { message: "Product updated", product: { ...productResponse, sugars: 4.2, nutriScore: "b" } },
            },
            {
                method: "DELETE", path: "/api/products/:id", auth: true, postman: "5. Delete",
                description: "Delete a product.",
                responses: ["200 { message, id }", "404 not found", "401 / 403 API key"],
                responseExample: { error: "API key required. Send it in the x-api-key header." },
                responseLabel: "Example 401 response (no key)",
            },
        ],
    },
    {
        group: "Suggestion box API",
        routes: [
            {
                method: "GET", path: "/api/suggestions", auth: false, postman: "6. Suggestion box",
                description: "All suggestions, newest first. Optional ?status=pending|approved|rejected.",
                example: "/api/suggestions?status=pending",
                responses: ["200 { count, suggestions }", "400 bad status"],
                responseExample: { count: 1, suggestions: [{ id: 12, name: "Oat Milk Original", status: "pending", submittedBy: "Visitor", "...": "..." }] },
            },
            {
                method: "GET", path: "/api/suggestions/:id", auth: false, postman: "6. Suggestion box",
                description: "One suggestion by its number id.",
                responses: ["200 suggestion", "404 not found"],
            },
            {
                method: "POST", path: "/api/suggestions", auth: false, postman: "6. Suggestion box",
                description: "Anyone can suggest a product (saved as pending). Same rules as products, plus note (max 500) and submittedBy (max 100).",
                body: { name: "Oat Milk Original", brand: "Oatly", calories: 46, sugars: 4, note: "Dairy-free option", submittedBy: "Visitor" },
                responses: ["201 { message, suggestion }", "400 validation"],
                responseExample: { message: "Suggestion received", suggestion: { id: 13, name: "Oat Milk Original", status: "pending" } },
            },
            {
                method: "PATCH", path: "/api/suggestions/:id", auth: true, postman: "6. Suggestion box",
                description: "Approve or reject a pending suggestion. Approving creates the product in a transaction.",
                body: { status: "approved" },
                responses: ["200 { message, suggestion, product? }", "400 bad status", "404 not found", "409 already reviewed", "401 / 403 API key"],
                responseExample: { error: "This suggestion was already approved." },
                responseLabel: "Example 409 response",
            },
            {
                method: "DELETE", path: "/api/suggestions/:id", auth: true, postman: "6. Suggestion box",
                description: "Delete a suggestion.",
                responses: ["200 { message, id }", "404 not found", "401 / 403 API key"],
            },
        ],
    },
    {
        group: "Pages (EJS)",
        routes: [
            { method: "GET", path: "/", description: "Home page with the product count.", example: "/" },
            { method: "GET", path: "/products", description: "All products as cards; filter by food group and Nutri-Score, sort by name, Nutri-Score, calories or sugar.", example: "/products?sort=grade" },
            { method: "GET/POST", path: "/products/add", description: "Admin only. Add-product form; POST validates, rejects a duplicate barcode (409), and saves.", example: "/products/add" },
            { method: "GET", path: "/products/:id", description: "Public. Product details; admins also see Edit and Delete.", example: "/products/nc-001" },
            { method: "GET/POST", path: "/products/:id/edit", description: "Admin only. Edit form; POST validates and saves." },
            { method: "POST", path: "/products/:id/delete", description: "Admin only. Deletes the product (HTML forms can only send GET/POST)." },
            { method: "GET/POST", path: "/search", description: "Search form and results.", example: "/search" },
            { method: "GET", path: "/suggestions/new", description: "Suggest-a-product form.", example: "/suggestions/new" },
            { method: "GET", path: "/suggestions", description: "Signed-in users. Review table; only admins see Approve / Reject / Delete.", example: "/suggestions" },
            { method: "POST", path: "/suggestions/:id/approve, /reject, /delete", description: "Admin only. Review actions (approve uses a transaction)." },
            { method: "GET/POST", path: "/login", description: "Public. Sign in; a wrong username or password gives the same generic message (401).", example: "/login" },
            { method: "GET/POST", path: "/register", description: "Public. Create a viewer account (password hashed with bcrypt).", example: "/register" },
            { method: "POST", path: "/logout", description: "Signed-in users. Ends the session in Neon and clears the cookie." },
            { method: "GET", path: "/dashboard", description: "Signed-in users. Counts and links; admins also see user totals.", example: "/dashboard" },
            { method: "GET", path: "/docs", description: "This page.", example: "/docs" },
        ],
    },
];
