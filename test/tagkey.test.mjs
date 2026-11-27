import { test } from "node:test";
import assert from "node:assert/strict";
import { judgedIndex, tagKey } from "../pipeline/lib/tagkey.mjs";

test("새 발언이 앞에 들어와도 같은 발언의 판정을 재사용한다", () => {
  const first = { conferNum: 42, seq: 7, name: "의원", text: "전력망을 확충해야 합니다." };
  const second = { ...first, text: "전력망을 확충할 필요가 없습니다." };
  const judgment = { key: tagKey(first), relevant: true, stance: "favor" };
  const updated = { ...first, text: "전력망을\n확충해야 합니다." };
  const index = judgedIndex([judgment], [second, updated]);

  assert.equal(index.get(tagKey(updated)), judgment);
  assert.equal(index.has(tagKey(second)), false);
});

test("순번만 있는 옛 판정은 원래 발언에 연결하고 없는 순번은 버린다", () => {
  const speeches = [
    { conferNum: 42, seq: 1, name: "의원", text: "안건을 시작합니다." },
    { conferNum: 42, seq: 2, name: "의원", text: "수소 버스가 필요합니다." },
  ];
  const old = { id: 1, relevant: true, stance: "favor" };
  const index = judgedIndex([old, { id: 5, relevant: false }], speeches);

  assert.deepEqual([...index], [[tagKey(speeches[1]), old]]);
  assert.equal(index.has(tagKey(speeches[0])), false);
});
