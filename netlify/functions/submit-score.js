const crypto = require("crypto");

const MAX_SCORE = 60;          // the most anyone could realistically catch in 30 seconds
const MIN_SECONDS = 27;        // a real round lasts 30s, small allowance for network delay
const MAX_AGE_SECONDS = 600;   // tickets expire after 10 minutes

function reply(statusCode, body) {
  return {
    statusCode: statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}

// Checks the stamp on the ticket. Returns the ticket contents, or null if fake.
function verifyToken(token, secret) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const body = parts[0];
  const sig = parts[1];

  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    return JSON.parse(Buffer.from(body, "base64url").toString());
  } catch (e) {
    return null;
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return reply(405, { error: "Method not allowed" });
  }

  const secret = process.env.GAME_SECRET;
  if (!secret) {
    return reply(500, { error: "Server not configured" });
  }

  let data;
  try {
    data = JSON.parse(event.body);
  } catch (e) {
    return reply(400, { error: "Invalid request" });
  }

  // 1. Check the name and score
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const score = data.score;
  if (name.length < 1 || name.length > 20) {
    return reply(400, { error: "Name must be 1 to 20 characters" });
  }
  if (!Number.isInteger(score) || score < 1 || score > MAX_SCORE) {
    return reply(400, { error: "Invalid score" });
  }

  // 2. Check the game ticket
  const ticket = verifyToken(data.token, secret);
  if (!ticket || typeof ticket.id !== "string" || typeof ticket.start !== "number") {
    return reply(400, { error: "Invalid game ticket" });
  }
  const elapsed = (Date.now() - ticket.start) / 1000;
  if (elapsed < MIN_SECONDS) {
    return reply(400, { error: "Game was too short" });
  }
  if (elapsed > MAX_AGE_SECONDS) {
    return reply(400, { error: "Game ticket expired" });
  }

  // 3. Save. The database refuses a ticket id it has already seen.
  const res = await fetch(process.env.SUPABASE_URL + "/rest/v1/scores", {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_SERVICE_KEY,
      "Content-Type": "application/json",
      Prefer: "return=minimal"
    },
    body: JSON.stringify({ player_name: name, score: score, game_id: ticket.id })
  });

  if (res.status === 409) {
    return reply(409, { error: "This game was already submitted" });
  }
  if (!res.ok) {
    console.error("Supabase error:", res.status, await res.text());
    return reply(500, { error: "Could not save score" });
  }
  return reply(200, { ok: true });
};
