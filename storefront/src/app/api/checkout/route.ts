import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:7001"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const cookieStore = await cookies()
    const sessionId = cookieStore.get("session_id")?.value
    const tenantId = process.env.NEXT_PUBLIC_TENANT_ID

    if (!sessionId || !tenantId) {
      return NextResponse.json(
        { error: "Missing session or tenant information" },
        { status: 400 }
      )
    }

    // Forward to backend
    const response = await fetch(`${API_URL}/store/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-session-id": sessionId,
        "x-tenant-id": tenantId,
      },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      const errorData = await response.text()
      return NextResponse.json(
        {
          error: "Checkout failed",
          details: errorData,
        },
        { status: response.status }
      )
    }

    const data = await response.json()
    return NextResponse.json(data)
  } catch (error) {
    console.error("Checkout API error:", error)
    return NextResponse.json(
      {
        error: "Internal server error",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    )
  }
}
