import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { parse } from "yaml";

interface Operation {
  operationId: string;
  responses: Record<string, unknown>;
}
type Doc = { paths: Record<string, Record<string, Operation>> };

export const contractText = readFileSync("contract/openapi.yaml", "utf8");
const doc = parse(contractText) as Doc;
const METHODS = ["get", "post", "put", "patch", "delete"];

export const contractOperations = Object.entries(doc.paths).flatMap(([path, item]) =>
  METHODS.filter((m) => item[m]).map((method) => ({ method, path, operationId: item[method]!.operationId })),
);

const ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false });
addFormats.default(ajv);
ajv.addSchema({ ...doc, $id: "contract" });

const escape = (s: string): string => encodeURIComponent(s.replaceAll("~", "~0").replaceAll("/", "~1"));

function operationFor(method: string, pathname: string) {
  const candidates = contractOperations.filter(
    (o) => o.method === method && new RegExp(`^${o.path.replace(/\{\w+\}/g, "[^/]+")}$`).test(pathname),
  );
  // A literal path such as /approvals/bulk-deny wins over /approvals/{approval_id}.
  return candidates.sort((a, b) => Number(a.path.includes("{")) - Number(b.path.includes("{")))[0];
}

/** Throws when a response is not one the contract allows. */
export async function assertMatchesContract(request: Request, response: Response): Promise<void> {
  const method = request.method.toLowerCase();
  const pathname = new URL(request.url).pathname.replace("/api/v1", "");
  const op = operationFor(method, pathname);
  if (!op) throw new Error(`${method} ${pathname} is not in the contract`);
  const at = `${op.operationId} ${response.status}`;

  let declared = doc.paths[op.path]![method]!.responses[String(response.status)] as { $ref?: string; content?: Record<string, unknown> } | undefined;
  if (!declared) throw new Error(`${at} is not declared in the contract`);
  let pointer = `#/paths/${escape(op.path)}/${method}/responses/${response.status}`;
  if (declared.$ref) {
    pointer = declared.$ref;
    declared = pointer.slice(2).split("/").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], doc) as typeof declared;
  }

  const raw = await response.clone().text();
  if (!declared.content) {
    if (raw) throw new Error(`${at} should have no body`);
    return;
  }
  const type = (response.headers.get("content-type") ?? "").split(";")[0]!;
  if (!declared.content[type]) throw new Error(`${at} has undeclared content type ${type}`);
  if (type !== "application/json") return;

  const validate = ajv.compile({ $ref: `contract${pointer}/content/${escape(type)}/schema` });
  if (!validate(JSON.parse(raw))) throw new Error(`${at} breaks the contract:\n${ajv.errorsText(validate.errors, { separator: "\n" })}`);
}
