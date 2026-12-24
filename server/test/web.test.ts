import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { startTestApp } from "./helpers.js";

test("serves the built frontend with a fallback to index.html", async () => {
  const webDir = await mkdtemp(path.join(tmpdir(), "web-"));
  await mkdir(path.join(webDir, "assets"));
  await writeFile(path.join(webDir, "index.html"), "<h1>App</h1>");
  await writeFile(path.join(webDir, "assets", "app.js"), "1");
  const t = await startTestApp({ webDir });
  try {
    expect((await t.app.inject("/")).body).toBe("<h1>App</h1>");
    expect((await t.app.inject("/receipts/123")).body).toBe("<h1>App</h1>");
    expect((await t.app.inject("/assets/app.js")).body).toBe("1");
    for (const url of ["/assets/old.js", "/api/unknown", "/api"]) {
      const response = await t.app.inject(url);
      expect(response.statusCode, url).toBe(404);
      expect(response.json()).toEqual({ error: "Not found" });
    }
  } finally {
    await t.stop();
    await rm(webDir, { recursive: true, force: true });
  }
});
