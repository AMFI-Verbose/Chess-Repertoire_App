/**
 * A local SMTP sink, so "mail is sent" can be true on a machine with no mail
 * provider. It speaks just enough SMTP for nodemailer, writes each message to
 * `.mail/`, and answers 250 to everything.
 *
 *   npm run mail:sink
 *   SMTP_HOST="127.0.0.1" SMTP_PORT="1025" npm start
 *
 * Then every confirmation link, reset link and assignment notice really travels
 * over SMTP and lands in a file you can open. Nothing leaves the machine.
 * Kill the sink and the app falls back to handing the link to the page, so the
 * sink is a convenience, not a requirement.
 */
import net from "node:net";
import fs from "node:fs";
import path from "node:path";

const port = Number(process.env.SMTP_PORT || 1025);
const out = path.join(process.cwd(), ".mail");
fs.mkdirSync(out, { recursive: true });

const stamp = () =>
  new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");

net
  .createServer((socket) => {
    let buffer = "";
    let inData = false;
    let body = "";
    let from = "";
    let rcpt = [];

    socket.write("220 chess-repertoire mail sink\r\n");

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let breakAt = buffer.indexOf("\r\n");
      while (breakAt !== -1) {
        const line = buffer.slice(0, breakAt);
        buffer = buffer.slice(breakAt + 2);

        if (inData) {
          if (line === ".") {
            inData = false;
            // RFC 5321: a leading dot on a line is doubled on the wire.
            const message = body.replace(/^\.\./gm, ".");
            const file = path.join(out, `${stamp()}-${Math.random().toString(36).slice(2, 7)}.eml`);
            fs.writeFileSync(file, message);
            const subject = /^Subject: (.*)$/m.exec(message)?.[1] ?? "(no subject)";
            console.log(`[mail] ${from} → ${rcpt.join(", ")}  ${subject}`);
            console.log(`[mail]   ${file}`);
            body = "";
            rcpt = [];
            socket.write("250 2.0.0 queued\r\n");
          } else {
            body += `${line}\r\n`;
          }
        } else if (/^EHLO|^HELO/i.test(line)) {
          socket.write("250-chess-repertoire-mail-sink\r\n250-8BITMIME\r\n250 OK\r\n");
        } else if (/^MAIL FROM:/i.test(line)) {
          from = line.slice(10).replace(/^<|>.*$/g, "").trim() || "unknown";
          socket.write("250 2.1.0 OK\r\n");
        } else if (/^RCPT TO:/i.test(line)) {
          rcpt.push(line.slice(8).replace(/^<|>.*$/g, "").trim());
          socket.write("250 2.1.5 OK\r\n");
        } else if (/^DATA/i.test(line)) {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (/^RSET/i.test(line)) {
          body = "";
          rcpt = [];
          socket.write("250 2.0.0 OK\r\n");
        } else if (/^NOOP|^STARTTLS|^AUTH/i.test(line)) {
          // No TLS, no auth: this is a local sink for one developer.
          socket.write(/^STARTTLS/i.test(line) ? "454 4.7.0 TLS not available\r\n" : "250 2.0.0 OK\r\n");
        } else if (/^QUIT/i.test(line)) {
          socket.write("221 2.0.0 Bye\r\n");
          socket.end();
        } else if (line.length > 0) {
          socket.write("502 5.5.2 Command not implemented\r\n");
        }

        breakAt = buffer.indexOf("\r\n");
      }
    });

    socket.on("error", () => socket.destroy());
  })
  .listen(port, "127.0.0.1", () => {
    console.log(`Mail sink listening on smtp://127.0.0.1:${port}`);
    console.log(`Messages land in ${out}`);
    console.log("Set SMTP_HOST=127.0.0.1 and SMTP_PORT in .env, then restart the app.");
  });