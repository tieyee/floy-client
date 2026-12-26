// What Home says, from the rows alone.
import { test } from "node:test"; import assert from "node:assert/strict"; import { plan, since } from "../site/home.js";
const now = new Date(2026, 11, 25, 23, 30), B = [{ id: "b", film_by: "2027-01-08" }, { id: "old", film_by: "2026-12-24" }];
const t = (stage, id = stage, batch_id = "b") => ({ id, stage, batch_id, position: 1, title: id }), say = (...x) => { const p = plan(x, B, now); return [p.title, p.line, p.next?.words]; };
test("nothing yet, all done, and with Taiyi", () => {
  assert.equal(say()[0], "Nothing to do yet"); assert.equal(say(t("editing"))[0], "You are all done"); assert.match(say(t("editing"))[1], /working on one video/); assert.equal(say(t("editing"))[2], undefined);
});
test("the date belongs to recording and filming, not checking", () => {
  assert.deepEqual(say(t("film")), ["Film by 8 January", "1 thing left", "Start filming"]);
  assert.deepEqual(say(t("check")), ["One video to check", "", "Check the video"]);
  assert.deepEqual(say(t("check"), t("check", "c2"), t("voice")), ["Film by 8 January", "3 things left", "Check the first video"]);
  assert.deepEqual(say(t("post")), ["One video to post", "", "Post the video"]);
});
test("the nearest date wins, and a missed one says so plainly", () => { assert.deepEqual(say(t("film"), t("voice", "v", "old")).slice(0, 2), ["Film by 24 December", "2 things left. The date was yesterday."]); assert.equal(plan([t("film")], [{ id: "b", film_by: "2026-12-26" }], now).line, "1 thing left. That is tomorrow."); });
test("days are counted by the calendar, not by hours", () => { assert.equal(since(new Date(2026, 11, 25, 0, 5).toISOString(), now), "Ready since today"); assert.equal(since(new Date(2026, 11, 24, 23, 59).toISOString(), now), "Ready since yesterday"); assert.equal(since(new Date(2026, 11, 20).toISOString(), now), "Ready since 20 December"); });

test("undated work is named for what it is", () => { const x = (stage, o) => ({ id: stage, batch_id: "none", stage, position: 1, ...o }); assert.equal(plan([x("film")], []).title, "One video to film"); assert.equal(plan([x("voice")], []).title, "One voice note to record"); assert.equal(plan([x("writing", { unsent: true })], []).voice.length, 1); });
