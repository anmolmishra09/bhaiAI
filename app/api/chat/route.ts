
import Groq from "groq-sdk";
import { NextResponse } from "next/server";


export async function POST(request: Request) {
  try {
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Groq API key is missing." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const messages = body.messages;

    if (
      !Array.isArray(messages) ||
      messages.length === 0 ||
      messages.length > 20
    ) {
      return NextResponse.json(
        { error: "Invalid chat messages." },
        { status: 400 }
      );
    }

    const validMessages = messages.map((message) => {
      if (
        !["user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" ||
        !message.content.trim() ||
        message.content.length > 10000
      ) {
        throw new Error("Invalid message format.");
      }

      return {
        role: message.role as "user" | "assistant",
        content: message.content.trim(),
      };
    });

    const groq = new Groq({
      apiKey,
    });

    const completion = await groq.chat.completions.create({
      model: "openai/gpt-oss-120b",

      messages: [
        {
          role: "system",
          content:
            "You are MyAI, a helpful AI assistant. Reply clearly and helpfully. You understand Hindi and English. Always reply in the user's language.",
        },
        ...validMessages,
      ],

      temperature: 0.7,
      max_completion_tokens: 2048,
    });

    const reply = completion.choices[0]?.message?.content;

    if (!reply) {
      return NextResponse.json(
        { error: "Groq returned an empty response." },
        { status: 502 }
      );
    }

    return NextResponse.json({ reply });

  } catch (error: unknown) {
    console.error("Groq API Error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unknown Groq API error.",
      },
      { status: 500 }
    );
  }
}
