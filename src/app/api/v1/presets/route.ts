import { NextResponse } from "next/server";
import { listPresets, presetInput, savePreset } from "@/server/content/presets";
import { apiRoute, parseJson } from "@/server/http/handler";

export const GET = apiRoute({}, async ({ workspace }) => ({ presets: await listPresets(workspace.id) }));
export const POST = apiRoute({ role: "editor" }, async ({ req, user, workspace }) =>
  NextResponse.json({ preset: await savePreset({ workspaceId: workspace.id, userId: user.id }, await parseJson(req, presetInput)) }, { status: 201 }),
);
