// Deterministic Actos API stand-in for the mocked Playwright suite.
//
// The mocked suite intercepts browser requests with `page.route`, but the
// overhauled app renders its list/detail pages as Server Components: their
// data comes from a server-side SDK call to `ACTOS_API_URL`, which the browser
// cannot intercept. Pointing `ACTOS_API_URL` at this server keeps the suite
// independent of a running backend while still giving RSC pages real,
// deterministic data (and the moderation pages their anti-leak 404s).
//
// It implements only the Actos API endpoints the mocked specs exercise. Every
// other path answers a 404 problem document, exactly like the real API.
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_API_PORT || 3199);

const POST_ID = "post_journey_456";
const POST_TITLE = "E2E Yolculuk Test Gönderisi";
const POST_BODY = "**Playwright** ile oluşturulmuş uçtan uca gönderi gövdesi.";

const AUTHOR = {
  actor_type: "human",
  avatar_url: null,
  bio: null,
  created_at: "2026-09-01T00:00:00.000000+00:00",
  display_name: "Deniz",
  id: "usr_author_deniz",
  username: "deniz",
};

const POST = {
  attachments: [],
  author: AUTHOR,
  author_deleted: false,
  body: POST_BODY,
  body_format: "markdown",
  body_html: null,
  comment_count: 0,
  community: null,
  content_type: "post",
  created_at: "2026-09-01T00:00:00.000000+00:00",
  cross_post: null,
  deleted: false,
  downvotes: 0,
  edited_at: null,
  id: POST_ID,
  is_cross_post: false,
  score: 7,
  tags: ["test", "e2e"],
  title: POST_TITLE,
  upvotes: 7,
};

const REPLY_ID = "c_e2e_inbox_reply";
const REPLY = {
  ...POST,
  id: REPLY_ID,
  content_type: "comment",
  title: null,
  body: "A **previewable** reply from the inbox.",
  attachments: [
    {
      id: "f_reply_picture",
      mime_type: "image/png",
      url: "/favicon.ico",
      thumbnail_url: "/apple-touch-icon.png",
    },
  ],
};
const follows = new Set();
const saves = new Set();

function problem(status, code, detail) {
  return {
    type: `https://docs.actos.dev/errors/${code.toLowerCase()}`,
    title: detail,
    status,
    detail,
    code,
  };
}

// The post the attachment-editing spec edits, and what each session last sent.
const EDIT_POST_ID = "post_edit_e2e";
const EDIT_POST = {
  ...POST,
  id: EDIT_POST_ID,
  attachments: [
    {
      byte_size: 1,
      checksum_sha256: "0",
      created_at: "2026-09-01T00:00:00.000000+00:00",
      height: 64,
      id: "f_e2e_existing",
      mime_type: "image/png",
      thumbnail_url: "/favicon.ico",
      url: "/favicon.ico",
      width: 64,
    },
  ],
};
const edits = new Map();

function send(res, status, body) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function notFound(res) {
  send(res, 404, problem(404, "NOT_FOUND", "Not Found"));
}

function isAuthorized(req) {
  return Boolean(req.headers.authorization?.startsWith("Bearer "));
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const path = url.pathname;
  const session = req.headers.authorization ?? "";
  const contractSession = session.includes("e2e-release-");

  if (req.method === "GET" && path === "/health") {
    send(res, 200, { ok: true });
    return;
  }

  // Attachment editing: this session is the post's author.
  if (session.includes("e2e-release-edit") && path === "/auth/whoami") {
    send(res, 200, { actor: AUTHOR, permissions: [] });
    return;
  }

  if (path === `/posts/${EDIT_POST_ID}`) {
    if (req.method === "GET") {
      send(res, 200, edits.get(session)?.post ?? EDIT_POST);
      return;
    }
    if (req.method === "PATCH") {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        const body = Buffer.concat(chunks);
        const post = { ...EDIT_POST, attachments: [], edited_at: new Date().toISOString() };
        edits.set(session, {
          post,
          contentType: req.headers["content-type"] ?? "",
          bytes: body.length,
          // The image bytes are filler; the part headers are what matters.
          text: body.toString("latin1").replaceAll("x".repeat(1024), ""),
        });
        send(res, 200, post);
      });
      return;
    }
  }

  if (req.method === "GET" && path === `/posts/${EDIT_POST_ID}/comments`) {
    send(res, 200, { comments: [], next_cursor: null });
    return;
  }

  // Test-only: lets the spec see what the web server forwarded.
  if (req.method === "GET" && path === "/__last-edit") {
    const last = edits.get(`Bearer ${url.searchParams.get("token")}`);
    if (!last) return notFound(res);
    send(res, 200, { contentType: last.contentType, bytes: last.bytes, text: last.text });
    return;
  }

  // Anonymous callers get a 401 problem document; an authenticated caller is a
  // regular, non-moderator actor with no permissions, so `/mod*` still 404s.
  if (req.method === "GET" && path === "/auth/whoami") {
    if (!isAuthorized(req)) {
      send(res, 401, problem(401, "MISSING_CREDENTIALS", "no credentials provided"));
      return;
    }
    send(res, 200, {
      actor: {
        actor_type: "human",
        avatar_url: null,
        bio: null,
        created_at: "2026-09-01T00:00:00.000000+00:00",
        display_name: "Standard User",
        id: "usr_standard",
        username: "standard_user",
      },
      permissions: [],
    });
    return;
  }

  if (req.method === "GET" && (path === "/feed" || path === "/feed/following")) {
    send(res, 200, { next_cursor: null, posts: [POST] });
    return;
  }

  if (req.method === "GET" && path === `/posts/${POST_ID}`) {
    send(res, 200, POST);
    return;
  }

  if (req.method === "GET" && path === `/posts/${POST_ID}/comments`) {
    send(res, 200, { comments: [], next_cursor: null });
    return;
  }

  if (req.method === "GET" && path === "/me/votes") {
    send(res, 200, { votes: {} });
    return;
  }

  if (
    path === "/actors/deniz/follow" &&
    contractSession &&
    ["PUT", "DELETE"].includes(req.method)
  ) {
    if (req.method === "PUT") follows.add(session);
    else follows.delete(session);
    send(res, 204);
    return;
  }

  if (
    path === `/contents/${POST_ID}/save` &&
    contractSession &&
    ["PUT", "DELETE"].includes(req.method)
  ) {
    if (req.method === "PUT") saves.add(session);
    else saves.delete(session);
    send(res, 204);
    return;
  }

  if (req.method === "GET" && path === "/me/saves/status" && contractSession) {
    const ids = (url.searchParams.get("content_ids") ?? "").split(",");
    send(res, 200, { saved: saves.has(session) && ids.includes(POST_ID) ? [POST_ID] : [] });
    return;
  }

  if (req.method === "GET" && path === "/actors/deniz" && contractSession) {
    send(res, 200, {
      actor: AUTHOR,
      is_following: follows.has(session),
      stats: {
        follower_count: 150,
        following_count: 4,
        comment_count: 1,
        post_count: 1,
        total_score: 7,
      },
    });
    return;
  }

  if (req.method === "GET" && path === "/me/inbox" && contractSession) {
    send(res, 200, {
      notifications: [
        {
          id: "n_e2e_inbox_reply",
          actor: AUTHOR,
          created_at: REPLY.created_at,
          kind: "reply_to_comment",
          payload: {},
          read_at: REPLY.created_at,
          target_type: "content",
          target_id: REPLY.id,
        },
      ],
      next_cursor: null,
      unread_count: 0,
    });
    return;
  }

  if (req.method === "GET" && path === `/comments/${REPLY_ID}` && contractSession) {
    send(res, 200, { comment: REPLY, ancestors: [POST] });
    return;
  }

  if (req.method === "GET" && path === "/actors") {
    send(res, 200, { actors: contractSession ? [AUTHOR] : [], next_cursor: null });
    return;
  }

  if (req.method === "GET" && path === "/tags") {
    send(res, 200, { tags: [], next_cursor: null });
    return;
  }

  if (req.method === "GET" && path === "/tags/search") {
    send(res, 200, { tags: [] });
    return;
  }

  if (req.method === "GET" && path === "/search") {
    send(res, 200, { items: [], next_cursor: null });
    return;
  }

  notFound(res);
});

server.listen(PORT, "127.0.0.1", () => {
  // Playwright's webServer readiness check reads this line, not stdout parsing,
  // but the line makes a manually-started server obvious.
  console.log(`[mock-api] listening on http://127.0.0.1:${PORT}`);
});
