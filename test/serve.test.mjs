import { after, afterEach, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { EventEmitter, once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";
import os from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const launched = new EventEmitter();
const calls = [];
const blocked = [];
let dir, server;

before(async () => {
  dir = mkdtempSync(fileURLToPath(new URL("../.policy-server-test-", import.meta.url)));
  for (const subdir of ["pipeline", "data", "web"]) mkdirSync(join(dir, subdir));
  const entry = join(dir, "pipeline", "serve.mjs");
  copyFileSync(new URL("../pipeline/serve.mjs", import.meta.url), entry);

  const createServer = http.createServer;
  mock.method(http, "createServer", (...args) => {
    server = createServer(...args);
    const listen = server.listen.bind(server);
    server.listen = (_port, _host, ready) => listen(0, "127.0.0.1", ready);
    return server;
  });
  const connect = net.Socket.prototype.connect;
  mock.method(net.Socket.prototype, "connect", function (...args) {
    const options = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (options?.host !== "127.0.0.1" || options.port !== server?.address()?.port) {
      blocked.push(options);
      throw new Error("시험 서버 외 연결 차단");
    }
    return connect.apply(this, args);
  });
  mock.method(os, "networkInterfaces", () => ({}));
  mock.method(childProcess, "spawn", (command, args) => {
    assert.equal(command, "node");
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill() { this.emit("close", null); },
    });
    calls.push({ script: basename(args[0]), child });
    queueMicrotask(() => launched.emit("child", child));
    return child;
  });
  syncBuiltinESMExports();
  await import(pathToFileURL(entry).href);
  if (!server.listening) await once(server, "listening");
});

beforeEach(() => { calls.length = 0; });
afterEach(() => { assert.deepEqual(blocked.splice(0), []); });

after(async () => {
  if (server?.listening) {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
  mock.restoreAll();
  syncBuiltinESMExports();
  if (dir) rmSync(dir, { recursive: true });
});

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1", port: server.address().port, path, ...options,
      agent: false,
    }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
      res.on("error", reject);
    });
    req.setTimeout(3000, () => req.destroy(new Error("서버 응답 시간 초과")));
    req.on("error", reject);
    req.end();
  });
}

function update(path) {
  return request(path, { method: "POST", headers: { "X-Policy-Update": "1" } });
}

async function startUpdate(path) {
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(3000)]);
  const started = once(launched, "child", { signal });
  const response = update(path);
  try {
    const [child] = await Promise.race([
      started,
      response.then(({ status }) => assert.fail(`갱신 시작 전에 응답함: ${status}`)),
    ]);
    return { child, response };
  } finally {
    controller.abort();
  }
}

test("배포용 최신 기사를 우선 보내고 파일이 없으면 기본 기사로 돌아간다", async () => {
  const fallback = "window.NEWS_DATA = { byMember: {} };";
  const latest = 'window.NEWS_DATA = { byMember: { M001: [{ title: "최신 기사" }] } };';
  const runtimeFile = join(dir, "data", "news.js");
  writeFileSync(join(dir, "web", "news.js"), fallback, "utf8");
  writeFileSync(runtimeFile, latest, "utf8");

  const fresh = await request("/news.js");
  assert.equal(fresh.status, 200);
  assert.equal(fresh.body, latest);

  rmSync(runtimeFile);
  const bundled = await request("/news.js");
  assert.equal(bundled.status, 200);
  assert.equal(bundled.body, fallback);
});

test("바뀌지 않은 화면은 ETag가 맞으면 본문 없이 응답한다", async () => {
  writeFileSync(join(dir, "web", "index.html"), "<h1>정책돋보기</h1>", "utf8");

  const first = await request("/");
  assert.equal(first.status, 200);
  assert.equal(first.body, "<h1>정책돋보기</h1>");
  assert.ok(first.headers.etag);
  assert.equal(first.headers["cache-control"], "no-cache");

  const cached = await request("/", { headers: { "If-None-Match": first.headers.etag } });
  assert.equal(cached.status, 304);
  assert.equal(cached.headers.etag, first.headers.etag);
  assert.equal(cached.body, "");
});

test("국회 갱신 중 청와대 갱신을 눌러도 한 번만 실행한다", async () => {
  const { child, response } = await startUpdate("/api/update");
  const controller = new AbortController();
  try {
    const pending = update("/api/update-cabinet");
    const duplicate = await Promise.race([
      pending,
      once(launched, "child", { signal: controller.signal }).then(([extra]) => {
        extra.emit("close", 0);
        return pending;
      }),
    ]);
    assert.equal(duplicate.status, 409);
    assert.equal(JSON.parse(duplicate.body).success, false);
    assert.deepEqual(calls.map(({ script }) => script), ["update-assembly.mjs"]);
  } finally {
    controller.abort();
    child.emit("close", 0);
    await response;
  }
  assert.equal(JSON.parse((await response).body).success, true);
});

test("갱신에 실패하면 실패를 알리고 다음 갱신을 받는다", async () => {
  const first = await startUpdate("/api/update-cabinet");
  first.child.stderr.emit("data", Buffer.from("가짜 작업 실패"));
  first.child.emit("close", 1);
  const failed = await first.response;
  assert.equal(failed.status, 200);
  assert.deepEqual(JSON.parse(failed.body), {
    success: false, output: "", error: "가짜 작업 실패", code: 1,
  });

  const retry = await startUpdate("/api/update-cabinet");
  retry.child.stdout.emit("data", Buffer.from("재시도 성공"));
  retry.child.emit("close", 0);
  const succeeded = await retry.response;
  assert.equal(succeeded.status, 200);
  assert.deepEqual(JSON.parse(succeeded.body), {
    success: true, output: "재시도 성공", error: "", code: 0,
  });
  assert.deepEqual(calls.map(({ script }) => script), ["update-cabinet.mjs", "update-cabinet.mjs"]);
});
