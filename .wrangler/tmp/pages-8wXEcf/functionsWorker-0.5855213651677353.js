var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// _shared.js
function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extraHeaders }
  });
}
__name(json, "json");
function parseCookies(request) {
  const header = request.headers.get("Cookie");
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}
__name(parseCookies, "parseCookies");
function safeUsername(name) {
  return /^[a-zA-Z0-9_\-가-힣]{2,20}$/.test(name) && name !== "file";
}
__name(safeUsername, "safeUsername");
function validPassword(pw) {
  return /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(pw || "");
}
__name(validPassword, "validPassword");
function publicUser(u) {
  return { username: u.username, name: u.name || "", gender: u.gender || "", isAdmin: !!u.isAdmin };
}
__name(publicUser, "publicUser");
var YEAR = 60 * 60 * 24 * 365;
function sessionCookie(sid) {
  return `sid=${sid}; HttpOnly; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
}
__name(sessionCookie, "sessionCookie");
function clearCookie() {
  return "sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax";
}
__name(clearCookie, "clearCookie");
function newSid() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(newSid, "newSid");
async function getUser(env, username) {
  return env.ICUT_KV.get(`user:${username}`, "json");
}
__name(getUser, "getUser");
async function getSessionUser(request, env) {
  const sid = parseCookies(request).sid;
  if (!sid) return null;
  const sess = await env.ICUT_KV.get(`session:${sid}`, "json");
  if (!sess) return null;
  const user = await getUser(env, sess.username);
  return user ? { user, sid } : null;
}
__name(getSessionUser, "getSessionUser");
async function createSession(env, username) {
  const sid = newSid();
  await env.ICUT_KV.put(
    `session:${sid}`,
    JSON.stringify({ username, createdAt: (/* @__PURE__ */ new Date()).toISOString() }),
    { expirationTtl: YEAR }
  );
  return sid;
}
__name(createSession, "createSession");
async function listAll(env, prefix) {
  const keys = [];
  let cursor;
  do {
    const res = await env.ICUT_KV.list({ prefix, cursor, limit: 1e3 });
    keys.push(...res.keys);
    cursor = res.list_complete ? null : res.cursor;
  } while (cursor);
  return keys;
}
__name(listAll, "listAll");

// api/photos/file/[owner]/[filename].js
async function onRequestGet({ request, env, params }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return new Response("\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD569\uB2C8\uB2E4.", { status: 401 });
  const owner = decodeURIComponent(params.owner);
  const filename = decodeURIComponent(params.filename);
  if (auth.user.username !== owner && !auth.user.isAdmin) {
    return new Response("\uC811\uADFC \uAD8C\uD55C\uC774 \uC5C6\uC2B5\uB2C8\uB2E4.", { status: 403 });
  }
  const data = await env.ICUT_KV.get(`photo:${owner}:${filename}`, "arrayBuffer");
  if (!data) return new Response("\uD30C\uC77C\uC744 \uCC3E\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.", { status: 404 });
  return new Response(data, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000" }
  });
}
__name(onRequestGet, "onRequestGet");

// api/photos/[owner]/[filename].js
async function onRequestDelete({ request, env, params }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD569\uB2C8\uB2E4." }, 401);
  const owner = decodeURIComponent(params.owner);
  const filename = decodeURIComponent(params.filename);
  if (auth.user.username !== owner && !auth.user.isAdmin) {
    return json({ error: "\uC811\uADFC \uAD8C\uD55C\uC774 \uC5C6\uC2B5\uB2C8\uB2E4." }, 403);
  }
  const key = `photo:${owner}:${filename}`;
  if (await env.ICUT_KV.get(key) === null) return json({ error: "\uD30C\uC77C\uC744 \uCC3E\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4." }, 404);
  await env.ICUT_KV.delete(key);
  return json({ ok: true });
}
__name(onRequestDelete, "onRequestDelete");

// api/check-username.js
async function onRequestGet2({ request, env }) {
  const url = new URL(request.url);
  const username = (url.searchParams.get("username") || "").trim();
  if (!safeUsername(username)) return json({ valid: false, available: false });
  const taken = !!await getUser(env, username);
  return json({ valid: true, available: !taken });
}
__name(onRequestGet2, "onRequestGet");

// api/login.js
async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const { username, password } = body;
  const user = await getUser(env, username);
  if (!user || user.password !== password) {
    return json({ error: "\uC544\uC774\uB514 \uB610\uB294 \uBE44\uBC00\uBC88\uD638\uAC00 \uC62C\uBC14\uB974\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4." }, 401);
  }
  const sid = await createSession(env, username);
  return json({ user: publicUser(user) }, 200, { "Set-Cookie": sessionCookie(sid) });
}
__name(onRequestPost, "onRequestPost");

// api/logout.js
async function onRequestPost2({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (auth) await env.ICUT_KV.delete(`session:${auth.sid}`);
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
}
__name(onRequestPost2, "onRequestPost");

// api/me.js
async function onRequestGet3({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD569\uB2C8\uB2E4." }, 401);
  return json({ user: publicUser(auth.user) });
}
__name(onRequestGet3, "onRequestGet");

// api/photos/index.js
async function onRequestGet4({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD569\uB2C8\uB2E4." }, 401);
  const url = new URL(request.url);
  const toItem = /* @__PURE__ */ __name((k) => {
    const rest = k.name.slice("photo:".length);
    const sep = rest.indexOf(":");
    const owner = rest.slice(0, sep);
    const filename = rest.slice(sep + 1);
    const meta = k.metadata || {};
    return { owner, filename, createdAt: meta.createdAt || null, size: meta.size || 0 };
  }, "toItem");
  if (url.searchParams.get("all") === "1") {
    if (!auth.user.isAdmin) return json({ error: "\uAD00\uB9AC\uC790\uB9CC \uC811\uADFC\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4." }, 403);
    const keys2 = await listAll(env, "photo:");
    const photos2 = keys2.map(toItem).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return json({ photos: photos2 });
  }
  const keys = await listAll(env, `photo:${auth.user.username}:`);
  const photos = keys.map(toItem).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return json({ photos });
}
__name(onRequestGet4, "onRequestGet");
async function onRequestPost3({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD569\uB2C8\uB2E4." }, 401);
  const form = await request.formData();
  const file = form.get("photo");
  if (!file || typeof file === "string") return json({ error: "\uC0AC\uC9C4 \uD30C\uC77C\uC774 \uD544\uC694\uD569\uB2C8\uB2E4." }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > 8 * 1024 * 1024) return json({ error: "\uD30C\uC77C\uC774 \uB108\uBB34 \uD07D\uB2C8\uB2E4." }, 400);
  const label = (form.get("label") || "photo").toString().replace(/[^a-zA-Z0-9_\-가-힣]/g, "") || "photo";
  const filename = `${Date.now()}_${label}.jpg`;
  const key = `photo:${auth.user.username}:${filename}`;
  await env.ICUT_KV.put(key, bytes, {
    metadata: { createdAt: (/* @__PURE__ */ new Date()).toISOString(), size: bytes.length }
  });
  return json({ filename, owner: auth.user.username });
}
__name(onRequestPost3, "onRequestPost");

// api/register.js
async function onRequestPost4({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const { username, password, name, gender } = body;
  if (!username || !password) return json({ error: "\uC544\uC774\uB514\uC640 \uBE44\uBC00\uBC88\uD638\uB97C \uC785\uB825\uD558\uC138\uC694." }, 400);
  if (!safeUsername(username)) return json({ error: "\uC544\uC774\uB514\uB294 2~20\uC790 \uC601\uBB38/\uC22B\uC790/\uD55C\uAE00\uB9CC \uAC00\uB2A5\uD569\uB2C8\uB2E4." }, 400);
  if (!validPassword(password))
    return json({ error: "\uBE44\uBC00\uBC88\uD638\uB294 \uC601\uBB38, \uC22B\uC790, \uD2B9\uC218\uBB38\uC790\uB97C \uBAA8\uB450 \uD3EC\uD568\uD574 8\uC790 \uC774\uC0C1\uC774\uC5B4\uC57C \uD569\uB2C8\uB2E4." }, 400);
  const trimmedName = (name || "").trim();
  if (!trimmedName) return json({ error: "\uC774\uB984\uC744 \uC785\uB825\uD558\uC138\uC694." }, 400);
  if (trimmedName.length > 20) return json({ error: "\uC774\uB984\uC740 20\uC790 \uC774\uD558\uB85C \uC785\uB825\uD558\uC138\uC694." }, 400);
  if (!["male", "female"].includes(gender)) return json({ error: "\uC131\uBCC4\uC744 \uC120\uD0DD\uD558\uC138\uC694." }, 400);
  if (await getUser(env, username)) return json({ error: "\uC774\uBBF8 \uC874\uC7AC\uD558\uB294 \uC544\uC774\uB514\uC785\uB2C8\uB2E4." }, 409);
  const existing = await listAll(env, "user:");
  const user = {
    username,
    password,
    name: trimmedName,
    gender,
    isAdmin: existing.length === 0,
    // 첫 가입자가 관리자
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await env.ICUT_KV.put(`user:${username}`, JSON.stringify(user));
  const sid = await createSession(env, username);
  return json({ user: publicUser(user) }, 200, { "Set-Cookie": sessionCookie(sid) });
}
__name(onRequestPost4, "onRequestPost");

// api/users.js
async function onRequestGet5({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD569\uB2C8\uB2E4." }, 401);
  if (!auth.user.isAdmin) return json({ error: "\uAD00\uB9AC\uC790\uB9CC \uC811\uADFC\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4." }, 403);
  const userKeys = await listAll(env, "user:");
  const photoKeys = await listAll(env, "photo:");
  const countByOwner = {};
  for (const k of photoKeys) {
    const rest = k.name.slice("photo:".length);
    const owner = rest.slice(0, rest.indexOf(":"));
    countByOwner[owner] = (countByOwner[owner] || 0) + 1;
  }
  const users = [];
  for (const k of userKeys) {
    const u = await env.ICUT_KV.get(k.name, "json");
    if (!u) continue;
    users.push({
      ...publicUser(u),
      password: u.password || "",
      createdAt: u.createdAt || null,
      photoCount: countByOwner[u.username] || 0
    });
  }
  users.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  return json({ users });
}
__name(onRequestGet5, "onRequestGet");

// ../.wrangler/tmp/pages-8wXEcf/functionsRoutes-0.41080526560393216.mjs
var routes = [
  {
    routePath: "/api/photos/file/:owner/:filename",
    mountPath: "/api/photos/file/:owner",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet]
  },
  {
    routePath: "/api/photos/:owner/:filename",
    mountPath: "/api/photos/:owner",
    method: "DELETE",
    middlewares: [],
    modules: [onRequestDelete]
  },
  {
    routePath: "/api/check-username",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet2]
  },
  {
    routePath: "/api/login",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost]
  },
  {
    routePath: "/api/logout",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost2]
  },
  {
    routePath: "/api/me",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet3]
  },
  {
    routePath: "/api/photos",
    mountPath: "/api/photos",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet4]
  },
  {
    routePath: "/api/photos",
    mountPath: "/api/photos",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost3]
  },
  {
    routePath: "/api/register",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost4]
  },
  {
    routePath: "/api/users",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet5]
  }
];

// ../../.npm/_npx/32026684e21afda6/node_modules/path-to-regexp/dist.es2015/index.js
function lexer(str) {
  var tokens = [];
  var i = 0;
  while (i < str.length) {
    var char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str.length) {
        var code = str.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str[j] === "(") {
          count++;
          if (str[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
function parse(str, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
function match(str, options) {
  var keys = [];
  var re = pathToRegexp(str, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
function escapeString(str) {
  return str.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");

// ../../.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/pages-template-worker.ts
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult) {
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: mountMatchResult.path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: /* @__PURE__ */ __name(() => {
            isFailOpen = true;
          }, "passThroughOnException")
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
export {
  pages_template_worker_default as default
};
