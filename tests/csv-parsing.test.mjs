import test from "node:test";
import assert from "node:assert/strict";
import { parseCourseOfferText } from "../src/lib/data/courseOffers.ts";

test("parses header-based course CSV with quoted commas", () => {
  const rows = parseCourseOfferText('Code,Title,Dept,Credits\n"CSE 101","Intro, Computer Science",CSE,3');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, "CSE 101");
  assert.equal(rows[0].title, "Intro, Computer Science");
  assert.equal(rows[0].dept, "CSE");
  assert.equal(rows[0].credits, "3");
});

test("parses the supplied free-text course-offer layout", () => {
  const rows = parseCourseOfferText("58 A\n1 CSE 101 Introduction to Computing 3.0\nTotal = 1");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, "CSE 101");
  assert.equal(rows[0].title, "Introduction to Computing");
  assert.equal(rows[0].credits, "3.0");
  assert.equal(rows[0].batch, "58");
  assert.equal(rows[0].section, "A");
});

test("returns an empty result for an empty CSV", () => {
  assert.deepEqual(parseCourseOfferText("  \n"), []);
});
