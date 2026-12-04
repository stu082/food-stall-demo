const crypto = require("crypto");

exports.handler = async () => {
  const secret = process.env.GAME_SECRET;
  if (!secret) {
    return { statusCode: 500, body: JSON.stringify({ error: "Server not configured" }) };
  }

  // A ticket = a random id + the start time, stamped with our secret
  const payload = {
    id: crypto.randomBytes(12).toString("hex"),
    start: Date.now()
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify({ token: body + "." + sig })
  };
};
