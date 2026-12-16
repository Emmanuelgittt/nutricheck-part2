/******************************************************************************
 * NutriCheck - Part 4
 * scripts/create-user.js - creates (or resets) an account from the terminal.
 *
 * Usage:
 *   node scripts/create-user.js <username> <password> <admin|viewer> "<Full name>"
 * Example:
 *   node scripts/create-user.js admin "MyStrongPassw0rd!" admin "NutriCheck Admin"
 *
 * The password is hashed with bcrypt before it is saved; it is never stored.
 ******************************************************************************/

const bcrypt = require("bcryptjs");
const sequelize = require("../config/database");
const User = require("../models/User");

const [username, password, role = "viewer", name = username] = process.argv.slice(2);

const run = async () => {
    if (!username || !password) {
        console.log('Usage: node scripts/create-user.js <username> <password> <admin|viewer> "<Full name>"');
        process.exit(1);
    }
    if (!User.ROLES.includes(role)) throw new Error("Role must be admin or viewer.");
    if (password.length < 8) throw new Error("Password must be at least 8 characters.");

    await sequelize.authenticate();
    await User.sync(); // create the users table if it does not exist

    const passwordHash = await bcrypt.hash(password, 12);
    const [user, created] = await User.findOrCreate({
        where: { username: username.toLowerCase() },
        defaults: { name, passwordHash, role },
    });
    if (!created) await user.update({ name, passwordHash, role });

    console.log(`${created ? "Created" : "Updated"} ${role} account "${user.username}".`);
    await sequelize.close();
};

run().catch(async (err) => {
    console.error("Could not create the user:", err.message);
    await sequelize.close();
    process.exit(1);
});
