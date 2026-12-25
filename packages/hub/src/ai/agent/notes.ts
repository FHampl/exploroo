/** What the person wrote down for Claude Code about a tracker: the parts of their notes that speak of it. Reads only. */
import { basename, join } from "node:path";
import { z } from "zod";
import { here, isInside, listFolder, readText, realPlace } from "../../platform/index.js";

export interface Note {
  /** Whose it is, in words for the person. */
  from: string;
  text: string;
}

export interface About {
  server: string;
  tool: string;
  /** Looked at first: where the connector was added, and the folder linked in the settings. */
  folders: readonly string[];
  env: Readonly<Record<string, string>>;
}

const SETTINGS_BYTES = 64_000_000;
const NOTE_BYTES = 200_000;
const MOST_FOLDERS = 40;
const MOST_FILES = 400;
/** For all parts together. More would cost time and money without saying more. */
const MOST_LETTERS = 24_000;
const LONGEST_PART = 3000;
/** Such a note is about one thing, and a table of fields says little without the lines around it. */
const SMALL_NOTE = 6000;

const Projects = z.object({ projects: z.record(z.string(), z.unknown()).catch({}) });
/** Words in the name of a connector or tool that say nothing about which tracker it is. */
const COMMON = new Set(
  `claude server tracker connector issue issues ticket tickets task tasks story create make open submit report file
item items work card entry with from tool tools http https local remote staff team main test prod`.split(
    /\s+/,
  ),
);
const SPEAKS =
  /\b(issues?|tickets?|bugs?|fields?|project|priority|labels?|required|epic|assign\w*|component)\b/gi;

/** `claude.ai Board` with `createCardInBoard` is about "board". */
export function namesOf(server: string, tool: string): string[] {
  const words = `${server} ${tool}`
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z\d]+/);
  return [...new Set(words)].filter((word) => word.length >= 4 && !COMMON.has(word));
}

/** Split where the person did: at headings and empty lines. */
function partsOf(text: string): string[] {
  if (text.length <= SMALL_NOTE) return [text.trim()];
  const parts: string[] = [];
  for (const block of text.split(/\n(?=#)|\n\s*\n/)) {
    const last = parts.at(-1);
    if (last !== undefined && last.length + block.length < LONGEST_PART / 2)
      parts[parts.length - 1] = `${last}\n${block}`;
    else parts.push(block);
  }
  return parts.map((part) => part.trim().slice(0, LONGEST_PART));
}

function worth(part: string, names: readonly string[], isNear: boolean): number {
  const lower = part.toLowerCase();
  const named = names.filter((name) => lower.includes(name)).length;
  const speaks = Math.min(6, part.match(SPEAKS)?.length ?? 0);
  if (named === 0 || speaks === 0) return 0;
  return named * 3 + speaks + (isNear ? 4 : 0);
}

/** A cloned repository may hold a link to any file, so only what really lies in the folder is read. */
async function read(folder: string, path: string): Promise<string | undefined> {
  try {
    const real = await realPlace(join(folder, path));
    return isInside(await realPlace(folder), real) ? await readText(real, NOTE_BYTES) : undefined;
  } catch {
    // A note that cannot be read is no reason to stop.
    return undefined;
  }
}

const markdownIn = async (folder: string) =>
  (await listFolder(folder).catch(() => [])).flatMap(({ name, folder: isFolder }) =>
    !isFolder && name.endsWith(".md") ? [name] : [],
  );
const foldersIn = async (folder: string) =>
  (await listFolder(folder).catch(() => [])).flatMap(({ name, folder: isFolder }) =>
    isFolder ? [name] : [],
  );

interface Place {
  folder: string;
  files: string[];
  from: string;
  isNear: boolean;
}

/** Skills, commands, rules and agents tell how somebody works, and lie the same way at home and in a project. */
async function ownFiles(folder: string): Promise<string[]> {
  const lists = ["commands", "rules", "agents"].map(async (part) =>
    (await markdownIn(join(folder, part))).map((name) => join(part, name)),
  );
  const skills = (await foldersIn(join(folder, "skills"))).map((name) => join("skills", name, "SKILL.md"));
  return ["CLAUDE.md", ...skills, ...(await Promise.all(lists)).flat()];
}

/** Claude Code names the memory of a folder after its path. */
const asMemory = (folder: string) => folder.replace(/[^A-Za-z0-9]/g, "-");

async function placesFor({ folders, env }: About): Promise<Place[]> {
  const { home } = here();
  const own = env.CLAUDE_CONFIG_DIR ?? join(home, ".claude");
  const text = await readText(join(env.CLAUDE_CONFIG_DIR ?? home, ".claude.json"), SETTINGS_BYTES).catch(
    () => "",
  );
  let known: string[] = [];
  try {
    known = Object.keys(Projects.parse(JSON.parse(text ?? "")).projects);
  } catch {
    // Without its list, the folders that were named are still there.
  }
  const near = new Set(folders);
  const all = [...new Set([...folders, ...known])].slice(0, MOST_FOLDERS);
  const inProjects = all.map(async (folder): Promise<Place> => {
    const files = (await ownFiles(join(folder, ".claude"))).map((file) => join(".claude", file));
    const from = basename(folder);
    return {
      folder,
      files: ["CLAUDE.md", "CLAUDE.local.md", "AGENTS.md", ...files],
      from,
      isNear: near.has(folder),
    };
  });
  const memories = (await foldersIn(join(own, "projects"))).map(async (name): Promise<Place> => {
    const folder = join(own, "projects", name, "memory");
    const of = all.find((one) => asMemory(one) === name);
    const from = `memory of ${of ? basename(of) : (name.split("-").at(-1) ?? name)}`;
    return { folder, files: await markdownIn(folder), from, isNear: of !== undefined && near.has(of) };
  });
  const mine: Place = { folder: own, files: await ownFiles(own), from: "all projects", isNear: true };
  return [mine, ...(await Promise.all(inProjects)), ...(await Promise.all(memories))];
}

/** The parts that say most about logging issues there, best first, under a limit. */
export async function notesAbout(about: About): Promise<Note[]> {
  const names = namesOf(about.server, about.tool);
  if (names.length === 0) return [];
  const files = (await placesFor(about)).flatMap((place) => place.files.map((file) => ({ ...place, file })));
  const found = await Promise.all(
    files.slice(0, MOST_FILES).map(async ({ folder, file, from, isNear }) =>
      partsOf((await read(folder, file)) ?? "").map((text) => ({
        from: `${from}, ${file.endsWith("SKILL.md") ? `skill ${basename(join(file, ".."))}` : basename(file)}`,
        text,
        worth: worth(text, names, isNear),
      })),
    ),
  );
  let left = MOST_LETTERS;
  return found
    .flat()
    .filter((part) => part.worth > 0)
    .sort((one, other) => other.worth - one.worth)
    .flatMap(({ from, text }) => {
      left -= text.length;
      return left > 0 ? [{ from, text }] : [];
    });
}
