import { NextResponse } from "next/server";
import {
  getBidanDashboardSnapshot,
  markBidanNotificationsAsRead,
  deleteAllBidanNotifications,
} from "@/server/bidan-dashboard";
import { requireBidanModule } from "../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const snapshot = await getBidanDashboardSnapshot();
    return NextResponse.json(snapshot.notifikasi, {
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("Error fetching notifications:", error);
    return NextResponse.json(
      { error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function PATCH() {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    await markBidanNotificationsAsRead();
    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Error updating notifications:", error);
    return NextResponse.json(
      { error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function DELETE() {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    await deleteAllBidanNotifications();
    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Error deleting notifications:", error);
    return NextResponse.json(
      { error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

