import { NextResponse } from "next/server";

export function api(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
