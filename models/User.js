/******************************************************************************
 * NutriCheck - Part 4
 * models/User.js - the "users" table.
 *
 * We never store a password. We store a bcrypt hash of it (passwordHash).
 * role is "admin" (can change data) or "viewer" (signed-in read-only user).
 ******************************************************************************/

const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const ROLES = ["admin", "viewer"];

const User = sequelize.define(
    "User",
    {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        name: { type: DataTypes.STRING(100), allowNull: false, validate: { notEmpty: true } },
        username: {
            type: DataTypes.STRING(50),
            allowNull: false,
            unique: true, // no two accounts can share a username
            validate: { is: /^[a-z0-9_.-]{3,50}$/ },
        },
        passwordHash: { type: DataTypes.STRING(100), allowNull: false },
        role: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "viewer", validate: { isIn: [ROLES] } },
    },
    {
        tableName: "users",
        timestamps: true, // createdAt / updatedAt
    }
);

User.ROLES = ROLES;
module.exports = User;
