/** The report of one session: its name, its issues, and where its file and its pictures lie. */
import type { Draft } from "@exploroo/protocol";
import type { ReportSession } from "../delivery/render.js";

/** Named by day, time and site, so the report of one session never lands on that of another. */
function reportName(site: string, at: number): string {
  const [day = "", time = ""] = new Date(at).toISOString().split("T");
  const name = site
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${day}-${time.slice(0, 5).replace(":", "")}-${name || "session"}`;
}

export const newReport = (site: string, at: number): Report => ({
  session: { site, startedAt: at },
  name: reportName(site, at),
  drafts: [],
});

/** Joined the way the gate reads paths: as written in the settings, with forward slashes. */
export const inFolder = (folder: string, path: string) =>
  (/[\\/]$/.test(folder) || folder === "" ? folder : `${folder}/`) + path;
export const folderOf = (file: string) =>
  file.slice(0, Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\")) + 1);

export interface Report {
  session: ReportSession;
  name: string;
  drafts: Draft[];
}
