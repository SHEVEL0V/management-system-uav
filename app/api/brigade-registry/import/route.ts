import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { isRecord } from "@/lib/validation";
import { normalizeBrigadeRow } from "@/features/brigade-registry/lib/normalize";

const maxRowsPerRequest = 500;
const firestoreBatchSize = 400;

function isAuthorized(request: Request): boolean {
  const expected = process.env.BRIGADE_IMPORT_TOKEN;
  if (!expected) return false;

  const authHeader = request.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const customHeader = request.headers.get("x-import-token")?.trim() ?? "";
  const provided = bearer || customHeader;
  if (!provided) return false;

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export async function POST(request: Request) {
  if (!process.env.BRIGADE_IMPORT_TOKEN) {
    return NextResponse.json(
      { error: "BRIGADE_IMPORT_TOKEN is not configured." },
      { status: 503 },
    );
  }
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawRows = Array.isArray(body)
    ? body
    : isRecord(body) && Array.isArray(body.rows)
      ? body.rows
      : null;
  if (!rawRows) {
    return NextResponse.json(
      { error: "Expected a JSON array or { rows: [...] }." },
      { status: 400 },
    );
  }
  if (rawRows.length > maxRowsPerRequest) {
    return NextResponse.json(
      { error: `Maximum ${maxRowsPerRequest} rows per request.` },
      { status: 400 },
    );
  }

  const normalized = [];
  let skipped = 0;
  for (const rawRow of rawRows) {
    const row = normalizeBrigadeRow(rawRow);
    if (row) {
      normalized.push(row);
    } else {
      skipped += 1;
    }
  }

  const firestore = getAdminFirestore();
  for (let start = 0; start < normalized.length; start += firestoreBatchSize) {
    const chunk = normalized.slice(start, start + firestoreBatchSize);
    const batch = firestore.batch();
    for (const row of chunk) {
      const ref = firestore.collection("brigadeRegistry").doc(row.id);
      batch.set(
        ref,
        {
          date: row.date,
          name: row.name,
          nomenclatureCode: row.nomenclatureCode,
          serialNumber: row.serialNumber,
          type: row.type,
          quantity: row.quantity,
          unitOfMeasure: row.unitOfMeasure,
          unitName: row.unitName,
          serialNumberLower: row.serialNumber.toLocaleLowerCase("uk"),
          nomenclatureCodeLower: row.nomenclatureCode.toLocaleLowerCase("uk"),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }
    await batch.commit();
  }

  return NextResponse.json({
    imported: normalized.length,
    skipped,
    total: rawRows.length,
  });
}
