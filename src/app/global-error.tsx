"use client";

/**
 * Last-resort boundary: the root layout itself failed (typically the database
 * being unreachable at request time), so there is no nav and no theme shell to
 * fall back on. Kept deliberately plain and self-contained.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#f2f1ec",
          color: "#2e2d29",
          fontFamily:
            "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
          padding: "24px",
        }}
      >
        <div style={{ maxWidth: 460 }}>
          <p
            style={{
              margin: "0 0 12px",
              fontSize: 11,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: "#e0564b",
            }}
          >
            offline
          </p>
          <h1 style={{ margin: 0, fontSize: 26, letterSpacing: "-0.02em" }}>
            The app could not start.
          </h1>
          <p
            style={{
              margin: "12px 0 0",
              fontSize: 14,
              lineHeight: 1.6,
              color: "#75726a",
            }}
          >
            {error.message || "The server did not return a response."}
          </p>
          <p style={{ margin: "8px 0 0", fontSize: 13, lineHeight: 1.6 }}>
            If you run this locally, check that Postgres is up and try again.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 20,
              border: 0,
              borderRadius: 8,
              background: "#629924",
              color: "#fff",
              padding: "9px 16px",
              fontSize: 14,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}