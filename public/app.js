/* NutriCheck - small browser script (Part 4).
 * Helmet's Content-Security-Policy blocks inline JavaScript (onsubmit="...",
 * onerror="..."), so these two behaviours live here instead. */

// Ask before deleting: any form with data-confirm="message"
document.addEventListener("submit", (event) => {
    const message = event.target.getAttribute("data-confirm");
    if (message && !window.confirm(message)) event.preventDefault();
});

// Show the placeholder when a product photo fails to load
document.addEventListener("error", (event) => {
    const img = event.target;
    if (img.tagName === "IMG" && !img.src.endsWith("/placeholder.svg")) img.src = "/placeholder.svg";
}, true);
