// Token Radar entry point, rewritten for the submission.
// It scores the sealed snapshot, writes the ranked board, and
// assembles the offline dashboard the judge opens.
// Run it like this outside the grader:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
// Inside the grader the snapshot lives at /input and the
// result goes to /output, which MAKEFUN_OUTPUT_DIR replaces here.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { boardIssue, buildRadar, dataScript, parseSnapshot } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

// Folder this file sits in, so dashboard/ and screenshots/ are found
// no matter which working directory the command starts from.
const rootDir = fileURLToPath(new URL(".", import.meta.url));

// Limits the gate enforces on the text the dossier carries and
// on the screenshots that go with the entry.
const MAX_TEXT_BYTES = 65_536;
const SHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const GOOD_IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function flagValue(flag: string, fallback: string): string {
  const argv = process.argv;
  const pos = argv.indexOf(`--${flag}`);
  if (pos !== -1 && pos + 1 < argv.length) {
    return argv[pos + 1] as string;
  }
  const joined = argv.find((piece) => piece.startsWith(`--${flag}=`));
  if (joined === undefined) return fallback;
  return joined.slice(flag.length + 3);
}

function fail(message: string, code: number): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(code);
}

// Where the snapshot comes from: a file, or a directory holding snapshot.json.
const inputGiven = flagValue("input", "/input");
const snapshotPath = inputGiven.endsWith(".json")
  ? inputGiven
  : join(inputGiven, "snapshot.json");
if (!existsSync(snapshotPath)) {
  fail(
    `no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory> or mount the sealed /input`,
    2,
  );
}

// Where the finished board goes: /output in the grader, or the
// directory MAKEFUN_OUTPUT_DIR / --output names when run by hand.
const outputDir = flagValue(
  "output",
  process.env.MAKEFUN_OUTPUT_DIR ?? "/output",
);

const snapshotText = readFileSync(snapshotPath, "utf8");
const snapshot = parseSnapshot(snapshotText);
const { board, radar } = buildRadar(snapshot);
const problem = boardIssue(board, snapshot);
if (problem !== null) {
  fail(`the model wrote a board the gate refuses: ${problem}`, 1);
}

mkdirSync(outputDir, { recursive: true });
const boardPath = join(outputDir, "board.json");
writeFileSync(boardPath, `${JSON.stringify({ rows: board })}\n`);
const dataPath = join(outputDir, "data.js");
writeFileSync(dataPath, dataScript(radar));

function copyPlainFiles(sourceDir: string, destDir: string): string[] {
  if (!existsSync(sourceDir)) return [];
  mkdirSync(destDir, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(sourceDir)) {
    if (name.startsWith(".")) continue;
    const from = join(sourceDir, name);
    if (!statSync(from).isFile()) continue;
    copyFileSync(from, join(destDir, name));
    names.push(name);
  }
  return names;
}

const dashboardDir = join(outputDir, "dashboard");
copyPlainFiles(join(rootDir, "dashboard"), dashboardDir);
const shotDir = join(outputDir, "screenshots");
const shots = copyPlainFiles(join(rootDir, "screenshots"), shotDir);
if (shots.length < 3) {
  fail(
    `screenshots/ holds ${shots.length} image${shots.length === 1 ? "" : "s"}: hand in 3, the board, a detail view and a filtered view`,
    1,
  );
}
for (const shot of shots) {
  if (!GOOD_IMAGE_NAME.test(shot)) {
    fail(
      `screenshots/${shot}: a name is letters, digits and . _ -, 1 to 128 characters`,
      1,
    );
  }
}

// Dossier last, because the scorer rebuilds it from /output and
// compares the bytes, so it must see the finished files above.
const dossierPath = join(outputDir, "dossier.json");
writeFileSync(
  dossierPath,
  buildDossier(outputDir, {
    text_max_bytes: MAX_TEXT_BYTES,
    screenshots: SHOT_LIMITS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: wrote ${boardPath}, ${dataPath}, ${dashboardDir} (3 files), ${shotDir} (${shots.length} images) and ${dossierPath}\n`,
);
