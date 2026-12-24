import { spawn } from "node:child_process";
import { ScanError } from "./errors.js";

const TIMEOUT_MS = 30_000;
const MAX_CONCURRENT = 2;
const DEFAULT_LANGS = "ces+eng";
/** Page segmentation mode 6: one block of text. Beat mode 4 on tilted, noisy test receipts. */
const PAGE_MODE = "6";
/** Tesseract's certainty is 0-100. Paper edges and table tops "read" as text score far lower than print. */
const MIN_LINE_CONFIDENCE = 50;

/** Reads the text of a (preprocessed) image, one receipt line per text line. */
export async function recognise(image: Buffer): Promise<string> {
  const languages = await chooseLanguages();
  const tsv = await withSlot(() => runTesseract(["stdin", "stdout", "-l", languages, "--psm", PAGE_MODE, "tsv"], image));
  return linesFromTsv(tsv);
}

interface Word {
  left: number;
  width: number;
  height: number;
  confidence: number;
  text: string;
}

/** Joins Tesseract's word table into lines, drops unreliable lines and keeps column gaps wide. */
export function linesFromTsv(tsv: string): string {
  const lines = new Map<string, Word[]>();
  for (const row of tsv.split("\n").slice(1)) {
    const [level, page, block, paragraph, line, , left, , width, height, confidence, text] = row.split("\t");
    if (level !== "5" || !text?.trim()) continue; // level 5 = a word
    const key = [page, block, paragraph, line].join("-");
    const word = { left: Number(left), width: Number(width), height: Number(height), confidence: Number(confidence), text };
    if (isSpeck(word)) continue;
    lines.set(key, [...(lines.get(key) ?? []), word]);
  }
  return [...lines.values()].filter(isReliable).map(joinWords).join("\n");
}

/** A doubtful one- or two-letter "word" is usually dirt or a paper edge. Digits always stay. */
function isSpeck(word: Word): boolean {
  return word.confidence < MIN_LINE_CONFIDENCE && word.text.length <= 2 && !/\d/.test(word.text);
}

/** Average confidence, where long words count more than stray characters. */
function isReliable(words: Word[]): boolean {
  const characters = words.reduce((sum, word) => sum + word.text.length, 0);
  const weighted = words.reduce((sum, word) => sum + word.confidence * word.text.length, 0);
  return weighted / characters >= MIN_LINE_CONFIDENCE;
}

function joinWords(words: Word[]): string {
  const lineHeight = Math.max(...words.map((word) => word.height));
  return words.reduce((line, word, i) => {
    const previous = words[i - 1];
    if (!previous) return word.text;
    const gap = word.left - (previous.left + previous.width);
    return line + (gap > 1.5 * lineHeight ? "   " : " ") + word.text;
  }, "");
}

/** The languages from OCR_LANGS that are installed, else English, else whatever there is. */
export function pickLanguages(wanted: string, installed: string[]): string {
  const usable = wanted.split("+").filter((lang) => installed.includes(lang));
  if (usable.length > 0) return usable.join("+");
  const fallback = installed.includes("eng") ? "eng" : installed.find((lang) => lang !== "osd");
  if (!fallback) throw new ScanError("OCR_FAILED", "Tesseract has no language data installed.");
  return fallback;
}

let installedLanguages: string[] | undefined;

async function chooseLanguages(): Promise<string> {
  if (!installedLanguages) {
    const output = await runTesseract(["--list-langs"]);
    installedLanguages = output.split("\n").slice(1).map((line) => line.trim()).filter(Boolean);
  }
  return pickLanguages(process.env.OCR_LANGS || DEFAULT_LANGS, installedLanguages);
}

/** Runs the CLI without a shell, so no argument can ever be interpreted as a command. */
function runTesseract(args: string[], input?: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    // One thread per process: we run several processes instead, which is faster overall.
    const child = spawn("tesseract", args, { env: { ...process.env, OMP_THREAD_LIMIT: "1" } });
    const stdout: Buffer[] = [];
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, TIMEOUT_MS);

    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => (stderr = (stderr + chunk.toString()).slice(-1000)));
    child.stdin.on("error", () => {}); // Tesseract quit early; "close" below reports why
    child.on("error", (cause) => {
      clearTimeout(timer);
      reject(new ScanError("OCR_FAILED", "Tesseract could not be started. Is it installed?", { cause }));
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      if (timedOut) reject(new ScanError("OCR_FAILED", `Tesseract took longer than ${TIMEOUT_MS / 1000} s.`));
      else if (exitCode !== 0) reject(new ScanError("OCR_FAILED", `Tesseract failed: ${stderr.trim()}`));
      else resolve(Buffer.concat(stdout).toString("utf8"));
    });
    child.stdin.end(input);
  });
}

let running = 0;
const waiting: (() => void)[] = [];

/** Runs the task once fewer than MAX_CONCURRENT others are running. */
async function withSlot<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((wake) => waiting.push(wake));
  else running++;
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next(); // hand our slot straight to the next in line
    else running--;
  }
}
