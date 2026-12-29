// Neon HTTP SQL helper (server-only). DATABASE_URL never reaches the browser.
async function neonQuery(query, params = []) {
    const connectionString = String(process.env.DATABASE_URL || "").trim();
    if (!connectionString) return null;
    const host = new URL(connectionString).host;
    const resp = await fetch(`https://${host}/sql`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Neon-Connection-String": connectionString
        },
        body: JSON.stringify({ query, params })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.message || `Neon HTTP ${resp.status}`);
    return data.rows || [];
}
module.exports = { neonQuery };
