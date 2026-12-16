/******************************************************************************
 * NutriCheck - Part 4
 * middleware/auth.js - who may open a page.
 *
 *   requireLogin  -> any signed-in user (viewer or admin)
 *   requireAdmin  -> only users whose role is "admin"
 *
 * A visitor who is not signed in is sent to /login (and back afterwards).
 * A signed-in viewer who tries an admin page gets the 403 page.
 ******************************************************************************/

const requireLogin = (req, res, next) => {
    if (req.session && req.session.user) return next();
    req.session.returnTo = req.originalUrl; // come back here after signing in
    return res.redirect("/login");
};

const requireAdmin = (req, res, next) => {
    if (!req.session || !req.session.user) {
        req.session.returnTo = req.originalUrl;
        return res.redirect("/login");
    }
    if (req.session.user.role !== "admin") {
        return res.status(403).render("403", { title: "Not allowed" });
    }
    return next();
};

module.exports = { requireLogin, requireAdmin };
