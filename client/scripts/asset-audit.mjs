import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = path.resolve("public/assets");
const warningBytes = 500 * 1024;
let total = 0;
const rows = [];

async function walk(folder) {
  for (const name of await readdir(folder)) {
    const fullPath = path.join(folder, name);
    const info = await stat(fullPath);
    if (info.isDirectory()) {
      await walk(fullPath);
      continue;
    }
    total += info.size;
    rows.push({
      file: path.relative(root, fullPath),
      bytes: info.size
    });
  }
}

try {
  await walk(root);
  rows.sort((a, b) => b.bytes - a.bytes);

  console.log("Farm to Fortune asset audit");
  console.log("----------------------------------------");
  for (const row of rows) {
    const kb = (row.bytes / 1024).toFixed(1).padStart(7);
    const flag = row.bytes > warningBytes ? "  WARNING: over 500 KB" : "";
    console.log(`${kb} KB  ${row.file}${flag}`);
  }
  console.log("----------------------------------------");
  console.log(`Total: ${(total / 1024 / 1024).toFixed(2)} MB`);

  if (rows.some((row) => row.bytes > warningBytes)) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error("Asset audit failed:", error);
  process.exitCode = 1;
}
