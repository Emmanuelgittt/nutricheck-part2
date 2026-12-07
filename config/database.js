/******************************************************************************
 * NutriCheck - Part 3
 * config/database.js - connects Sequelize to our Neon PostgreSQL database.
 * The connection string is kept in a .env file (never commit it to GitHub).
 ******************************************************************************/

require("dotenv").config({ quiet: true });
const { Sequelize } = require("sequelize");

if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is missing. Copy .env.example to .env and paste your Neon connection string.");
    process.exit(1);
}

// Neon needs SSL. Local test databases can turn it off with DB_SSL=false.
const useSsl = process.env.DB_SSL !== "false";

const sequelize = new Sequelize(process.env.DATABASE_URL, {
    dialect: "postgres",
    logging: false,
    dialectOptions: useSsl ? { ssl: { require: true, rejectUnauthorized: false } } : {},
});

module.exports = sequelize;
