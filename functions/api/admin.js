const DEFAULTS = {
  author: "Twórca DziadekScript",
  title: "DziadekScript",
  openSource: true
};
const SALT = "dziadekscript-admin-v1:";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function verifyPassword(password, stored) {
  const [kind, rounds, salt, expected] = stored.split("$");
  if (kind !== "pbkdf2" || !/^\\d+$/.test(rounds) || !/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{64}$/.test(expected)) return false;
  const keyMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({name:"PBKDF2", hash:"SHA-256", salt:Uint8Array.from(salt.match(/../g), x => parseInt(x,16)), iterations:Number(rounds)}, keyMaterial, 256);
  const actual = [...new Uint8Array(bits)].map(x => x.toString(16).padStart(2,"0")).join("");
  return actual === expected;
}
async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}
async function makeToken(secret) {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify({
    admin: true, expires: Date.now() + 8 * 60 * 60 * 1000
  })));
  return payload + "." + await sign(payload, secret);
}
async function validToken(token, secret) {
  if (typeof token !== "string" || token.length > 2000) return false;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return false;
  if (signature !== await sign(payload, secret)) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    return data.admin === true && Number(data.expires) > Date.now();
  } catch { return false; }
}
async function readSettings(env) {
  try {
    const value = await env.SITE_SETTINGS.get("site-settings", "json");
    return { ...DEFAULTS, ...(value || {}) };
  } catch {
    return DEFAULTS;
  }
}
export async function onRequest({ request, env }) {
  if (!env.SITE_SETTINGS || !env.ADMIN_PASSWORD_HASH || !env.ADMIN_SESSION_SECRET) {
    return json({ error: "Brak konfiguracji panelu administratora w Cloudflare." }, 503);
  }
  if (request.method === "GET") return json(await readSettings(env));
  if (request.method !== "POST") return json({ error: "Niedozwolona metoda." }, 405);

  let body;
  try { body = await request.json(); }
  catch { return json({ error: "Nieprawidłowe dane." }, 400); }

  if (body.action === "login") {
    if (typeof body.password !== "string" || body.password.length > 200) {
      return json({ error: "Nieprawidłowe hasło." }, 401);
    }
    if (!await verifyPassword(body.password, env.ADMIN_PASSWORD_HASH)) {
      return json({ error: "Nieprawidłowe hasło." }, 401);
    }
    return json({ token: await makeToken(env.ADMIN_SESSION_SECRET) });
  }

  if (body.action === "save") {
    if (!await validToken(body.token, env.ADMIN_SESSION_SECRET)) {
      return json({ error: "Sesja wygasła. Zaloguj się ponownie." }, 401);
    }
    const settings = body.settings;
    if (!settings || typeof settings !== "object" ||
        typeof settings.author !== "string" || settings.author.trim().length > 60 ||
        typeof settings.title !== "string" || !settings.title.trim() || settings.title.trim().length > 60 ||
        typeof settings.openSource !== "boolean") {
      return json({ error: "Sprawdź autora, tytuł i ustawienie Open Source." }, 400);
    }
    const clean = {
      author: settings.author.trim(),
      title: settings.title.trim(),
      openSource: settings.openSource
    };
    await env.SITE_SETTINGS.put("site-settings", JSON.stringify(clean));
    return json({ ok: true, settings: clean });
  }

  return json({ error: "Nieznana operacja." }, 400);
}
