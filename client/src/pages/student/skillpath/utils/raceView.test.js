import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import i18next from "i18next";
import { boatPosition, nextStepText, raceTitle, rewardDay, subjectBars } from "./raceView.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const locale = (language) => JSON.parse(read(`../../../../i18n/locales/${language}/skillpath.json`));
const words = { en: locale("en"), ar: locale("ar") };
const translator = async (language) => {
  const i18n = i18next.createInstance();
  await i18n.init({ lng: language, ns: ["skillpath"], defaultNS: "skillpath", resources: { [language]: { skillpath: words[language] } }, interpolation: { escapeValue: false } });
  return i18n.t;
};

test("the title and the next step read as the design does", async () => {
  const t = await translator("en");
  assert.equal(raceTitle(1, t), "You are 1st!");
  assert.equal(raceTitle(4, t), "You are 4th");
  assert.deepEqual([2, 3, 11, 12, 13, 21, 22].map((place) => raceTitle(place, t).split(" ").at(-1)), ["2nd", "3rd", "11th", "12th", "13th", "21st", "22nd"]);
  assert.equal(raceTitle(null, t), "A new race starts!");
  assert.equal(nextStepText({ kind: "gap", points: 20, place: 3 }, t), "Get 20 more points to reach 3rd place.");
  assert.equal(nextStepText({ kind: "gap", points: 1, place: 2 }, t), "Get 1 more point to reach 2nd place.");
  assert.equal(nextStepText({ kind: "front", points: 40 }, t), "You are 40 points in front. Well done!");
  assert.equal(nextStepText({ kind: "tie" }, t), "One more right answer can move you up.");
  assert.equal(nextStepText({ kind: "frontTie" }, t), "You and 2nd place have the same points. Keep going!");
  assert.equal(nextStepText({ kind: "alone" }, t), "You are in front. Well done!");
  assert.equal(nextStepText({ kind: "start" }, t), "Answer one question to put your boat in the race.");
});

test("Arabic has every sentence too", async () => {
  const t = await translator("ar");
  assert.equal(raceTitle(4, t), "أنت في المركز 4");
  assert.equal(nextStepText({ kind: "gap", points: 20, place: 3 }, t), "اجمع 20 نقطة أخرى للوصول إلى المركز 3.");
  assert.equal(nextStepText({ kind: "gap", points: 5, place: 3 }, t), "اجمع 5 نقاط أخرى للوصول إلى المركز 3.");
});

test("a boat is measured against 1st place, or 100 points early in the week", () => {
  assert.equal(boatPosition(230, 230), 1);
  assert.equal(boatPosition(115, 230), 0.5);
  assert.equal(boatPosition(40, 40), 0.4);
  assert.equal(boatPosition(0, 0), 0);
});

test("the best subject fills its bar", () => {
  assert.deepEqual(subjectBars([{ name: "English", points: 80 }, { name: "Math", points: 40 }]).map((row) => row.percent), [100, 50]);
  assert.deepEqual(subjectBars([]), []);
});

test("a reward shows its own day, and the year of an older one", () => {
  const now = new Date("2026-12-25T12:00:00");
  assert.equal(rewardDay("2026-11-20T12:00:00", "en", now), "November 20");
  assert.equal(rewardDay("2025-11-20T12:00:00", "en", now), "November 20, 2025");
});

test("every text on both leaderboard pages exists, so no one hears a raw key", () => {
  const has = (language, key) => {
    const parts = key.split(".");
    const last = parts.pop();
    const node = parts.reduce((value, part) => value?.[part], words[language]);
    return [last, `${last}_other`, `${last}_ordinal_other`].some((name) => typeof node?.[name] === "string");
  };
  const files = [
    "./raceView.js", "../StudentLeaderboardPage.jsx", "../components/RaceList.jsx", "../components/MyPoints.jsx", "../components/PointRules.jsx",
    "../components/ClassGoal.jsx", "../components/WeekDays.jsx", "../../../skillpath/SkillPathLeaderboardPage.jsx"
  ];
  const keys = files.flatMap((file) => [...read(file).matchAll(/["'`]([a-z]+(?:\.[A-Za-z]+)+)["'`]/g)].map((match) => match[1]))
    .filter((key) => key.split(".")[0] in words.en);
  assert.ok(keys.length > 60, String(keys.length));
  for (const key of keys) for (const language of ["en", "ar"]) assert.ok(has(language, key), `${language}: ${key}`);
});

test("students read points, never XP", () => {
  assert.doesNotMatch(JSON.stringify([words.en.race, words.ar.race]), /XP/);
});

test("every rule in the page's CSS names the page, so it wins in any load order", () => {
  const selectors = read("../studentLeaderboard.css")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{/g, "").replace(/\{[^{}]*\}/g, "{}")
    .split(/\{\}|\}/).flatMap((part) => part.split(/,(?![^(]*\))/)).map((selector) => selector.trim()).filter(Boolean);
  assert.ok(selectors.length > 30);
  for (const selector of selectors) assert.match(selector, /\.sp-page\.lb-page/);
});
