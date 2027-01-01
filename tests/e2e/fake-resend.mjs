// Stands in for the Resend API during browser tests and keeps what it is sent.
import http from "node:http";

const sent = [];
http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.setHeader("content-type", "application/json");
    if (req.method === "POST" && req.url === "/emails") {
      const key = req.headers["idempotency-key"];
      const email = JSON.parse(Buffer.concat(chunks).toString());
      const known = sent.find((e) => e.key === key);
      if (!known) sent.push({ id: `email-${sent.length + 1}`, key, ...email });
      res.end(JSON.stringify({ id: known?.id ?? sent.at(-1).id }));
    } else {
      res.end(JSON.stringify(sent));
    }
  })
  .listen(Number(process.env.FAKE_RESEND_PORT), "127.0.0.1");
