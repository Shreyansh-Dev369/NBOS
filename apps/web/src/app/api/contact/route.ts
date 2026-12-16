import { NextRequest, NextResponse } from "next/server";

interface ContactPayload {
  category?: unknown;
  name?: unknown;
  email?: unknown;
  organization?: unknown;
  message?: unknown;
}

const VALID_CATEGORIES = new Set([
  "workspace_onboarding",
  "module_architecture",
  "enterprise_deployment",
  "security_review",
  "general_inquiry",
]);

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

export async function POST(request: NextRequest) {
  let body: ContactPayload;
  try {
    body = (await request.json()) as ContactPayload;
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "invalid_json",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 }
    );
  }

  const category = cleanString(body.category, 64) || "general_inquiry";
  const name = cleanString(body.name, 120);
  const email = cleanString(body.email, 160);
  const organization = cleanString(body.organization, 160);
  const message = cleanString(body.message, 4000);

  if (!VALID_CATEGORIES.has(category)) {
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: "Please choose a valid inquiry category.",
        },
      },
      { status: 400 }
    );
  }

  if (name.length < 2) {
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: "Full name must be at least 2 characters.",
        },
      },
      { status: 400 }
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: "Please enter a valid work email address.",
        },
      },
      { status: 400 }
    );
  }

  if (message.length < 15) {
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: "Message must include at least 15 characters of context.",
        },
      },
      { status: 400 }
    );
  }

  const webhookUrl = process.env.NBOS_CONTACT_WEBHOOK_URL?.trim() || "";
  if (!webhookUrl) {
    return NextResponse.json(
      {
        error: {
          code: "contact_delivery_unconfigured",
          message:
            "Automated email/webhook delivery is not configured on this server (NBOS_CONTACT_WEBHOOK_URL is unset). Your inquiry was validated locally but not transmitted.",
        },
      },
      { status: 503 }
    );
  }

  try {
    const upstream = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.NBOS_CONTACT_WEBHOOK_SECRET
          ? { Authorization: `Bearer ${process.env.NBOS_CONTACT_WEBHOOK_SECRET}` }
          : {}),
      },
      body: JSON.stringify({
        source: "nbos_web_contact",
        category,
        name,
        email,
        organization: organization || null,
        message,
        receivedAt: new Date().toISOString(),
      }),
    });

    if (!upstream.ok) {
      return NextResponse.json(
        {
          error: {
            code: "contact_upstream_error",
            message: `Configured contact webhook returned HTTP ${upstream.status}. Nothing was silently discarded.`,
          },
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      delivered: true,
      message: "Inquiry validated and forwarded via configured server webhook.",
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "contact_network_error",
          message: "Unable to reach the configured contact delivery webhook right now.",
        },
      },
      { status: 502 }
    );
  }
}
