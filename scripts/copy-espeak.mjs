import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkg = dirname(require.resolve("@spelling-creator/spellophone/package.json"));
const from = join(pkg, "espeak-ng-data");
const to = join(import.meta.dirname, "..", "public", "espeak-ng-data");
mkdirSync(to, { recursive: true });
for (const name of ["manifest.json", "core.bin.gz", "en_dict.gz"]) {
  cpSync(join(from, name), join(to, name));
}
