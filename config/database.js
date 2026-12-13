/******************************************************************************
 * NutriCheck - Part 3
 * config/database.js - connects Sequelize to our Neon PostgreSQL database.
 * The connection string is kept in a .env file (never commit it to GitHub).
 ******************************************************************************/

require("dotenv").config({ quiet: true });
const { Sequelize } = require("sequelize");

if (!process.env.DATABASE_URL) {
    const message = "DATABASE_URL is missing. Copy .env.example to .env (or add it in Vercel > Settings > Environment Variables) and paste your Neon connection string.";
    if (process.env.VERCEL) throw new Error(message); // Vercel shows this in the function logs
    console.error(message);
    process.exit(1);
}

// Neon needs SSL. Local test databases can turn it off with DB_SSL=false.
const useSsl = process.env.DB_SSL !== "false";

const sequelize = new Sequelize(process.env.DATABASE_URL, {
    dialect: "postgres",
    dialectModule: require("pg"), // load pg directly so Vercel bundles it
    logging: false,
    pool: { max: 5, min: 0, idle: 10000 }, // small pool: serverless functions open few connections
    dialectOptions: useSsl ? { ssl: { require: true, rejectUnauthorized: false } } : {},
});

module.exports = sequelize;
