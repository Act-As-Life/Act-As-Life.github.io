import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, dirname, basename } from "node:path";
const project = resolve(fileURLToPath(new URL("../", import.meta.url)));
const output = resolve(project, "_site");
if (dirname(output) !== project || basename(output) !== "_site") throw Error("Unexpected build output path");
await rm(output, { recursive: true, force: true });
