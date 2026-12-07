/******************************************************************************
 * NutriCheck - Part 3
 * models/Product.js - the "products" table.
 *
 * Nested JSON decision:
 *   - The "nutrition" object is split into separate number columns
 *     (calories, fat, sugars ...) so we can filter and sort on them in SQL.
 *   - The "ingredients" array is stored in one JSONB column, because we only
 *     display it and never search inside it.
 ******************************************************************************/

const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Product = sequelize.define(
    "Product",
    {
        id: { type: DataTypes.STRING(20), primaryKey: true },          // e.g. "nc-001"
        barcode: { type: DataTypes.STRING(20) },
        name: { type: DataTypes.STRING(200), allowNull: false, validate: { notEmpty: true } },
        brand: { type: DataTypes.STRING(200) },
        quantity: { type: DataTypes.STRING(50) },
        foodGroup: { type: DataTypes.STRING(100) },
        nutriScore: { type: DataTypes.STRING(1), validate: { isIn: [["a", "b", "c", "d", "e"]] } },
        novaGroup: { type: DataTypes.INTEGER, validate: { min: 1, max: 4 } },
        image: { type: DataTypes.TEXT },
        imageSmall: { type: DataTypes.TEXT },
        // nutrition values per 100 g (flattened from the nested object)
        calories: { type: DataTypes.FLOAT },
        fat: { type: DataTypes.FLOAT },
        saturatedFat: { type: DataTypes.FLOAT },
        carbohydrates: { type: DataTypes.FLOAT },
        sugars: { type: DataTypes.FLOAT },
        fiber: { type: DataTypes.FLOAT },
        proteins: { type: DataTypes.FLOAT },
        salt: { type: DataTypes.FLOAT },
        ingredients: { type: DataTypes.JSONB, defaultValue: [] },
    },
    {
        tableName: "products",
        timestamps: true, // adds createdAt / updatedAt
    }
);

module.exports = Product;
