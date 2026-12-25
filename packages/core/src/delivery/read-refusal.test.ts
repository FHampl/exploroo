/** What trackers answer when they do not take an issue, in the shapes that are around. */
import { expect, test } from "vitest";
import { readRefusal } from "./read-refusal.js";

const inner = {
  errorMessages: ["Service area: Service area is required."],
  errors: { cf_20417: "Service area is required." },
};
const AREAS = [
  { id: "301", value: "Orders" },
  { id: "10119", value: "Billing" },
];
const HOSTED = JSON.stringify({
  error: true,
  message: `Failed to create issue: Bad Request. ${JSON.stringify(inner)}`,
  repairHint: "Fix each entry in problems. Then retry.",
  problems: [
    {
      field: "cf_20417",
      name: "Service area",
      reason: "Service area is required.",
      canOmit: false,
      allowedValues: AREAS,
      expectedShape: { type: "option", custom: "select" },
    },
  ],
  rateLimit: { remaining: 9 },
  statusCode: 400,
});

test("[ISS-6.a] a refusal over a field of the team's own gives its name, the reason and what it accepts", () => {
  expect(readRefusal(HOSTED)).toEqual({
    says: "Service area is required.",
    wants: [
      {
        field: "cf_20417",
        name: "Service area",
        reason: "Service area is required.",
        options: [
          { label: "Orders", value: { id: "301" } },
          { label: "Billing", value: { id: "10119" } },
        ],
        takes: "text",
      },
    ],
  });
});

test.each([
  ["a map of errors", '{"errors":{"team":["can\'t be blank"]}}', "team", "team: can't be blank."],
  [
    "a list with paths",
    'MCP error -32602: Invalid arguments: [{"code":"invalid_type","path":["issue","team"],"message":"Required"}]',
    "team",
    "team: Required.",
  ],
  [
    "a list with loc",
    '{"detail":[{"loc":["body","team"],"msg":"field required"}]}',
    "team",
    "team: field required.",
  ],
  ["a pointer", '{"errors":[{"pointer":"/data/team","detail":"is missing"}]}', "team", "team: is missing."],
])("[ISS-6.a] it reads %s", (_name, answer, field, says) => {
  const read = readRefusal(answer);
  expect(read.wants.map((want) => want.field)).toEqual([field]);
  expect(read.says).toBe(says);
});

test("[ISS-5.c] an answer that names no field is told in its own words, without the data around them", () => {
  expect(readRefusal("The project is archived, so it takes no new issues.")).toEqual({
    says: "The project is archived, so it takes no new issues.",
    wants: [],
  });
  expect(readRefusal('{"error":{"message":"You may not add issues here"},"statusCode":403}')).toEqual({
    says: "You may not add issues here.",
    wants: [],
  });
  expect(readRefusal('{"path":"/api/issue","message":"Not found"}')).toEqual({
    says: "Not found.",
    wants: [],
  });
  expect(readRefusal('{"code":17}').says).toBe("");
});

test("[SEC-6.b] a hostile answer stays short, plain and small", () => {
  const field = (at: number) => ({ field: `f${at}`, reason: `x\u202e${"y".repeat(9000)}`, options: AREAS });
  const { wants, says } = readRefusal(
    JSON.stringify({ problems: Array.from({ length: 90 }, (_, at) => field(at)) }),
  );
  expect(wants).toHaveLength(20);
  expect(wants[0]?.reason.length).toBeLessThanOrEqual(500);
  expect(says.length).toBeLessThanOrEqual(600);
  expect(says).not.toContain("\u202e");
  let deep: unknown = "end";
  for (let at = 0; at < 500; at++) deep = { deep };
  expect(readRefusal(JSON.stringify(deep)).wants).toEqual([]);
});
