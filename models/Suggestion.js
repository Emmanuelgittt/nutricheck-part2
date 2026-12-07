/******************************************************************************
 * NutriCheck - Part 3
 * models/Suggestion.js - the "suggestions" table (the suggestion box).
 *
 * Visitors suggest products they want added. Each suggestion starts as
 * "pending". When it is approved, a real row is created in "products" and
 * its id is saved in productId.
 ******************************************************************************/

const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Suggestion = sequelize.define(
    "Suggestion",
    {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        name: { type: DataTypes.STRING(200), allowNull: false },
        brand: { type: DataTypes.STRING(200) },
        quantity: { type: DataTypes.STRING(50) },
        foodGroup: { type: DataTypes.STRING(100) },
        nutriScore: { type: DataTypes.STRING(1) },
        novaGroup: { type: DataTypes.INTEGER },
        image: { type: DataTypes.TEXT },
        calories: { type: DataTypes.FLOAT },
        fat: { type: DataTypes.FLOAT },
        saturatedFat: { type: DataTypes.FLOAT },
        carbohydrates: { type: DataTypes.FLOAT },
        sugars: { type: DataTypes.FLOAT },
        fiber: { type: DataTypes.FLOAT },
        proteins: { type: DataTypes.FLOAT },
        salt: { type: DataTypes.FLOAT },
        ingredients: { type: DataTypes.JSONB, defaultValue: [] },
        note: { type: DataTypes.STRING(500) },             // why they want it added
        submittedBy: { type: DataTypes.STRING(100) },      // optional name
        status: {
            type: DataTypes.STRING(10),
            allowNull: false,
            defaultValue: "pending",
            validate: { isIn: [["pending", "approved", "rejected"]] },
        },
        productId: { type: DataTypes.STRING(20) },         // set when approved
    },
    { tableName: "suggestions", timestamps: true }
);

module.exports = Suggestion;
