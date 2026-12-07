/******************************************************************************
 * NutriCheck - Part 3
 * scripts/import-to-neon.js
 *
 * Moves our Part 2 JSON data (data/products.json) into the Neon PostgreSQL
 * "products" table.
 *
 * Run once with:  node scripts/import-to-neon.js
 * It is safe to run again: it rebuilds the table each time.
 ******************************************************************************/

const sequelize = require("../config/database");
const Product = require("../models/Product");
const products = require("../data/products.json");

// Turn one JSON product into one table row (flatten the nutrition object)
const toRow = (p) => ({
    id: p.id,
    barcode: p.barcode,
    name: p.name,
    brand: p.brand,
    quantity: p.quantity,
    foodGroup: p.foodGroup,
    nutriScore: p.nutriScore,
    novaGroup: p.novaGroup,
    image: p.image,
    imageSmall: p.imageSmall,
    calories: p.nutrition.calories,
    fat: p.nutrition.fat,
    saturatedFat: p.nutrition.saturatedFat,
    carbohydrates: p.nutrition.carbohydrates,
    sugars: p.nutrition.sugars,
    fiber: p.nutrition.fiber,
    proteins: p.nutrition.proteins,
    salt: p.nutrition.salt,
    ingredients: p.ingredients,
});

const run = async () => {
    try {
        await sequelize.authenticate();
        console.log("Connected to the database.");

        await Product.sync({ force: true }); // create (or re-create) the table
        console.log('Table "products" is ready.');

        await Product.bulkCreate(products.map(toRow), { validate: true });

        const count = await Product.count();
        console.log(`JSON records: ${products.length}`);
        console.log(`Rows imported into PostgreSQL: ${count}`);
    } catch (err) {
        console.error("Import failed:", err.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
};

run();
