import { expect, test } from "vitest";
import { labGate } from "../workers/lab/gate.ts";

const ask = (path: string, headers = {}, key: string | undefined = "secret", method = "GET") => {
  const request = new Request(`https://example.com${path}`, { headers, method });
  return labGate(request, new URL(request.url), key);
};

test("closed without a key, and always closed when none is configured", () => {
  expect(ask("/lab")?.status).toBe(404);
  expect(ask("/lab?key=wrong!")?.status).toBe(404);
  const request = new Request("https://example.com/lab?key=");
  expect(labGate(request, new URL(request.url), undefined)?.status).toBe(404);
});

test("the key in the address is stored and removed from the address", () => {
  const answer = ask("/lab/road?key=secret&day=3")!;
  expect(answer.status).toBe(302);
  expect(answer.headers.get("location")).toBe("/lab/road?day=3");
  expect(answer.headers.get("set-cookie")).toMatch(/lab_key=secret;.*HttpOnly.*Secure/);
});

test("cookie or header lets a request through", () => {
  expect(ask("/api/lab/book", { cookie: "a=b; lab_key=secret" }, "secret", "POST")).toBeNull();
  expect(ask("/api/lab/book/print", { "x-lab-key": "secret" })).toBeNull();
});
