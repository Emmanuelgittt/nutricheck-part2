/******************************************************************************
 * NutriCheck route list - used to build the /docs page.
 * Every API route here has a matching request in
 * postman/NutriCheck.postman_collection.json (folder shown in "postman").
 * When we add or change a route, we update it here AND in Postman.
 ******************************************************************************/

const productExample = {
    name: "Greek Yogurt Plain",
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

module.exports = [
    {
        group: "Products API",
        routes: [
            {
                method: "GET", path: "/api/products", auth: false, postman: "1. Read",
                description: "All products. Optional filters: ?grade=a..e and ?group=<food group>.",
                example: "/api/products?grade=a",
                responses: ["200 { count, products }", "400 grade is not a–e"],
            },
            {
                method: "GET", path: "/api/products/:id", auth: false, postman: "1. Read",
                description: "One product by id.",
                example: "/api/products/nc-001",
                responses: ["200 product", "404 product not found"],
            },
            {
                method: "GET", path: "/api/search", auth: false, postman: "2. Search",
                description: "Search by name or brand (case-insensitive). ?keyword= is required.",
                example: "/api/search?keyword=choco",
                responses: ["200 { keyword, count, results }", "400 keyword missing"],
            },
            {
                method: "POST", path: "/api/products", auth: true, postman: "3. Create",
                description: "Add a product. The server validates every field and gives it the next id.",
                body: productExample,
                responses: ["201 { message, product }", "400 { error, details }", "401 no API key", "403 wrong API key"],
            },
            {
                method: "PUT", path: "/api/products/:id", auth: true, postman: "4. Update",
                description: "Change any fields of a product; the result is validated again.",
                body: { sugars: 4.2, nutriScore: "b" },
                responses: ["200 { message, product }", "400 validation", "404 not found", "401 / 403 API key"],
            },
            {
                method: "DELETE", path: "/api/products/:id", auth: true, postman: "5. Delete",
                description: "Delete a product.",
                responses: ["200 { message, id }", "404 not found", "401 / 403 API key"],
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
            },
            {
                method: "PATCH", path: "/api/suggestions/:id", auth: true, postman: "6. Suggestion box",
                description: "Approve or reject a pending suggestion. Approving creates the product in a transaction.",
                body: { status: "approved" },
                responses: ["200 { message, suggestion, product? }", "400 bad status", "404 not found", "409 already reviewed", "401 / 403 API key"],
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
            { method: "GET", path: "/products", description: "All products as cards; filter by food group and Nutri-Score.", example: "/products" },
            { method: "GET/POST", path: "/products/add", description: "Add-product form; POST validates and saves." , example: "/products/add" },
            { method: "GET", path: "/products/:id", description: "Product details with Edit and Delete.", example: "/products/nc-001" },
            { method: "GET/POST", path: "/products/:id/edit", description: "Edit form; POST validates and saves." },
            { method: "POST", path: "/products/:id/delete", description: "Deletes the product (HTML forms can only send GET/POST)." },
            { method: "GET/POST", path: "/search", description: "Search form and results.", example: "/search" },
            { method: "GET", path: "/suggestions/new", description: "Suggest-a-product form.", example: "/suggestions/new" },
            { method: "GET", path: "/suggestions", description: "Review table with Approve / Reject / Delete.", example: "/suggestions" },
            { method: "GET", path: "/docs", description: "This page.", example: "/docs" },
        ],
    },
];
