import fs from "node:fs";
import path from "node:path";

function processDir(dir: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      processDir(full);
    } else if (entry.isFile() && full.endsWith(".ts")) {
      const content = fs.readFileSync(full, "utf8");
      const replaced = content.replace(/(from\s+["'](\.{1,2}\/[^"']+)\.)js(["'])/g, "$1ts$3");
      if (replaced !== content) {
        fs.writeFileSync(full, replaced, "utf8");
        console.log("Updated:", full);
      }
    }
  }
}

processDir("./src");
