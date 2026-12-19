import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim().slice(0, 7);
for (const file of ["public/index.html", "android/app/src/main/assets/public/index.html"]) {
  const html = readFileSync(file, "utf8");
  writeFileSync(file, html.replace(/<html(?: data-build="[a-f0-9]+")? /, `<html data-build="${commit}" `));
}
