import { NextResponse } from "next/server";
import { csvImportInput, importCsvDrafts } from "@/server/content/csv-import";
import { apiRoute, parseJson } from "@/server/http/handler";

/** Bulk CSV → review-first drafts for one account. Scheduling happens after review, per the approval rules. */
export const POST = apiRoute({ role: "editor" }, async ({ req, user, workspace }) =>
  NextResponse.json(await importCsvDrafts({ workspaceId: workspace.id, userId: user.id }, await parseJson(req, csvImportInput)), { status: 201 }),
);
