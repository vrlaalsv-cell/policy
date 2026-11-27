import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("썸네일은 같은 이름에 JPG를 쓰고 최신이면 다시 만들지 않는다", (t) => {
  const dir = mkdtempSync(fileURLToPath(new URL("../.policy-thumbs-test-", import.meta.url)));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const folder of ["scripts", "bin", "web/images/parliament_photos"]) {
    mkdirSync(join(dir, folder), { recursive: true });
  }
  copyFileSync(new URL("../scripts/make_thumbs.sh", import.meta.url), join(dir, "scripts/make_thumbs.sh"));
  const photos = join(dir, "web/images/parliament_photos");
  const thumbnail = join(dir, "web/images/parliament_thumbs/시험 의원.jpg");
  const jpeg = join(photos, "시험 의원.jpg");
  const png = join(photos, "시험 의원.png");
  writeFileSync(jpeg, "JPG 원본", "utf8");
  writeFileSync(png, "PNG 원본", "utf8");
  const past = new Date(2020, 0, 1);
  const future = new Date(Date.now() + 86_400_000);
  utimesSync(jpeg, past, past);
  utimesSync(png, future, future);

  // 그림을 바꾸는 대신, 어떤 원본과 출력 경로를 넘겼는지 기록한다.
  writeFileSync(join(dir, "bin/convert"), `#!/bin/bash
set -eu
input=${"$"}{1%\\[0\\]}
for output do :; done
printf '%s\\n' "${"$"}input" >> convert.log
cat "${"$"}input" > "${"$"}output"
`, { mode: 0o755 });

  function runScript() {
    const result = spawnSync("bash", [
      "--noprofile", "--norc", "-c", 'export PATH="$PWD/bin:$PATH"; exec bash --noprofile --norc scripts/make_thumbs.sh',
    ], {
      cwd: dir, env: { ...process.env, BASH_ENV: "", ENV: "" }, encoding: "utf8", timeout: 5000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
  }

  runScript();
  assert.equal(readFileSync(thumbnail, "utf8"), "JPG 원본");
  const log = join(dir, "convert.log");
  const expected = "web/images/parliament_photos/시험 의원.jpg\n";
  assert.equal(readFileSync(log, "utf8"), expected);

  runScript();
  assert.equal(readFileSync(log, "utf8"), expected);
});
