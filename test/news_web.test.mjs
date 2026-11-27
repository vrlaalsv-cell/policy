import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { buildNewsWeb } from "../pipeline/build_news_web.mjs";
import { paths } from "../pipeline/lib/env.mjs";

function build(t, input) {
  const dir = mkdtempSync(fileURLToPath(new URL("../.policy-news-test-", import.meta.url)));
  const original = { ...paths };
  t.after(() => {
    Object.assign(paths, original);
    rmSync(dir, { recursive: true });
  });
  paths.data = join(dir, "data");
  paths.web = join(dir, "web");
  mkdirSync(paths.data);
  mkdirSync(paths.web);
  writeFileSync(join(paths.data, "news.json"), JSON.stringify(input), "utf8");

  buildNewsWeb();
}

function readNews(folder) {
  const window = {};
  runInNewContext(readFileSync(join(folder, "news.js"), "utf8"), { window });
  return JSON.parse(JSON.stringify(window.NEWS_DATA));
}

test("기사 본문과 수집 시각을 웹과 배포용 파일에 함께 저장한다", (t) => {
  const meta = { source: "검색", days: 365, collectedAt: "2026-11-27 07:00:00" };
  const byMember = { M001: [{ title: "수소 버스 도입", excerpt: "시범 노선에서 운행한다." }] };
  build(t, { meta, byMember });

  const web = readNews(paths.web);
  assert.deepEqual(web.meta, meta);
  assert.deepEqual(web.byMember, byMember);
  assert.ok(web.labels.some(({ id }) => id === "POWER"));
  assert.deepEqual(readNews(paths.data), web);
});

test("의원별 기사만 담긴 옛 파일도 화면에서 불러올 수 있다", (t) => {
  const byMember = { M001: [{ title: "전력 공급 계획" }] };
  build(t, byMember);

  const web = readNews(paths.web);
  assert.deepEqual(web.byMember, byMember);
  assert.deepEqual(web.meta, { source: "", days: 0, collectedAt: "" });
});
